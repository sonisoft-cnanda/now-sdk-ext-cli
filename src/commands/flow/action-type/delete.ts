import {Flags} from '@oclif/core'
import {type ActionDeleteResult, ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {assertConfirmed, FlowAuthoringCommand, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeDelete extends FlowAuthoringCommand<typeof FlowActionTypeDelete> {
  static description = '--confirm must repeat the sys_id; there is no preview. The action is read back as gone, and steps that ' +
    'still point at it are reported.\n\n' +
    'Whether a flow uses the action is not checked. The platform records the delete in your current update ' +
    'set; that is not verified. nex has no undo, so save the document first (nex flow action-type show ' +
    '--json).'
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef',
  ]
  static flags = {
    confirm: Flags.string({description: 'The action\'s sys_id, repeated.', required: true}),
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['remove action', 'drop action', 'clean up', 'partial create'],
    output: '{sysId, scope, deleted, stepInstancesRemaining[], stepInstancesChecked, warnings[]}',
    seeAlso: ['flow action-type show', 'update-set current'],
    useFor: [
      'removing a custom action that is no longer used',
      'cleaning up after a create that could not be proven',
    ],
    useInstead: [
      {command: 'flow delete', for: 'a flow or subflow'},
      {command: 'flow update', for: 'taking a step out of a flow (deleteSteps)'},
      {command: 'flow action', for: 'running an action'},
    ],
  }
  static summary = 'Delete a custom action and check that it is gone.'

  protected checkInput(): void {
    super.checkInput()
    assertConfirmed(this.flags.confirm, this.flags['sys-id'], 'action')
  }

  public async run(): Promise<ActionDeleteResult> {
    const {flags} = this
    await this.expectUpdateSet(flags['update-set'])
    const result = await new ActionDesigner(this.instance).deleteAction(flags['sys-id'], {scope: flags.scope})
    this.print(new FlowAuthoringDisplayService().actionDelete(result))
    return result
  }
}
