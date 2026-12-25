import {type ActionDefinition, ActionDesigner, type ActionSaveResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {fileFlag, FlowAuthoringCommand, fullFlag, slim, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {actionDraftHints, writeHints} from '../../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeUpdate extends FlowAuthoringCommand<typeof FlowActionTypeUpdate> {
  static description = 'Read the document with nex flow action-type show --json, edit it, and pass the file. It must be the ' +
    'whole document: one that lacks a key of the current definition is refused, because the save replaces ' +
    'everything. state, the snapshots, the ids in action_status_metadata and the reserved outputs (names that ' +
    'start with __) must stay as they were read. The save is read back and compared with what was sent.\n\n' +
    'The save is captured in your current update set, which must be In progress and not a Default set. nex ' +
    'never switches it: select one with nex update-set use, and pass --update-set to have the write refused ' +
    'unless that is the one. A capture that could not be confirmed is a warning and does not change the exit ' +
    'code.\n\n' +
    'It is saved, not activated: do that with nex flow publish --action. nex has no undo, so keep the file ' +
    'you read. Needs write and execute permission.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --file action.json',
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --file action.json --json',
  ]
  static flags = {
    file: fileFlag('Full action definition, as nex flow action-type show --json prints it.'),
    full: fullFlag,
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['edit action', 'change action script', 'action designer', 'modify step'],
    output: '{sysId, scope, status, httpWriteConfirmed, captureContext, capture{status, ...}, warnings[]}; with --full also definition',
    seeAlso: ['flow action-type show', 'flow action-type test', 'flow publish'],
    useFor: [
      'changing the script, inputs or outputs of a custom action',
    ],
    useInstead: [
      {command: 'flow action-type create', for: 'a new action'},
      {command: 'flow update', for: 'a step of a flow, such as the input values it passes to an action; that takes only the changes'},
      {command: 'flow action', for: 'running an action'},
      {command: 'flow publish', for: 'making the saved action live (--action)'},
    ],
  }
  static summary = 'Replace the definition of a custom action with an edited full document.'

  public async run(): Promise<ActionSaveResult> {
    const {flags} = this
    const definition = await this.readDocument() as unknown as ActionDefinition
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Updating action ${flags['sys-id']}`])
    const result = await new ActionDesigner(this.instance).updateAction(flags['sys-id'], definition, {scope: flags.scope})
    this.print(new FlowAuthoringDisplayService().actionSave(result, 'Updated'))
    writeHints(actionDraftHints(result.sysId, this.connection()))
    return slim(result, flags.full)
  }
}
