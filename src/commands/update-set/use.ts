import {Args} from '@oclif/core'
import {type UseUpdateSetResult, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'
import {WorkingSetDisplayService} from '../../services/working-set-display.service.js'

export default class UpdateSetUse extends WorkingSetCommand<typeof UpdateSetUse> {
  static args = {
    set: Args.string({description: 'sys_id of an In progress, non-Default update set.', required: true}),
  }
  static description = `Saves apps.current_app (the set's application), sys_update_set and updateSetForScope<application>, so the
next session, background script or Table API write captures into this set. Keep "previous" from the result
and pass it to nex update-set restore when the work is done. Defaults are refused, and so is a set that is
not In progress.

The preferences are saved by a background script, so --read-only and --deny-execute refuse this command.
nex update-set current shows the working set without changing it.`
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json']
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['switch update set', 'set current update set', 'working set', 'select update set'],
    output: '{current{application, updateSet}, previous{application, updateSet}, updateSet{sysId, name, state, application, isDefault}}',
    seeAlso: ['update-set current', 'update-set restore', 'update-set create', 'update-set complete'],
    useFor: [
      'making an update set the one my changes are captured in',
      'switching to a set of another application (its application becomes current too)',
      'starting work on a story in its own set',
    ],
    useInstead: [
      {command: 'update-set current', for: 'seeing which set is current (it changes nothing without --set)'},
      {command: 'update-set restore', for: 'going back to the set you had before (it accepts a Default, which this refuses)'},
      {command: 'update-set create', for: 'a set that does not exist yet: create it, then use it'},
      {command: 'scope set', for: 'switching the current application only, with no update set chosen'},
    ],
  }
  static summary = 'Make an update set your working set, for every later session, and read it back.'
  protected workingSetAction = 'use'

  public async run(): Promise<UseUpdateSetResult> {
    const display = new WorkingSetDisplayService()
    const result = await new WorkingSetManager(this.instance).useUpdateSet(this.args.set)
    const safe = {current: result.current, previous: result.previous, updateSet: display.summary(result.updateSet)}
    if (!this.jsonEnabled()) for (const line of display.used(safe)) this.log(line)
    return safe
  }
}
