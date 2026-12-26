import {Flags} from '@oclif/core'
import {type RestoreWorkingSetResult, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'
import {WorkingSetDisplayService} from '../../services/working-set-display.service.js'

export default class UpdateSetRestore extends WorkingSetCommand<typeof UpdateSetRestore> {
  static description = `Pass previous.application and previous.updateSet from the result of nex update-set use. When that set has
closed since, the application's single In progress Default is made current instead, and the result says so
(fallback: application_default). An empty --update-set ("") asks for that Default directly.

Refused when the set belongs to another application than --application, or when the fallback is needed and
the application has no single In progress Default. The preferences are saved by a background script, so
--read-only and --deny-execute refuse this command. nex update-set current shows the result.`
  static examples = ['<%= config.bin %> <%= command.id %> --application global --update-set 0123456789abcdef0123456789abcdef']
  static flags = {
    application: Flags.string({description: 'previous.application: global or a sys_scope sys_id.', required: true}),
    'update-set': Flags.string({description: 'previous.updateSet: the update set sys_id.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['revert working set', 'previous update set', 'switch back', 'default update set'],
    output: '{restored{application, updateSet}, fallback?}',
    seeAlso: ['update-set use', 'update-set current', 'update-set complete'],
    useFor: [
      'returning to the update set you were in before nex update-set use',
      'leaving a set you have just completed (your preferences still point at it)',
    ],
    useInstead: [
      {command: 'update-set use', for: 'switching to a set for new work (it reports the "previous" pair that restore takes)'},
      {command: 'update-set current', for: 'seeing which set is current'},
    ],
  }
  static summary = 'Put back the working set that nex update-set use reported as "previous".'
  protected workingSetAction = 'restore'

  public async run(): Promise<RestoreWorkingSetResult> {
    const result = await new WorkingSetManager(this.instance).restoreWorkingSet({application: this.flags.application, updateSet: this.flags['update-set']})
    if (!this.jsonEnabled()) for (const line of new WorkingSetDisplayService().restored(result)) this.log(line)
    return result
  }
}
