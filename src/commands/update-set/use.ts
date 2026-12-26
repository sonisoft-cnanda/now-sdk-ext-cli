import {Args, Flags} from '@oclif/core'
import {type UseUpdateSetResult, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'
import {WorkingSetDisplayService} from '../../services/working-set-display.service.js'

export default class UpdateSetUse extends WorkingSetCommand<typeof UpdateSetUse> {
  static args = {
    set: Args.string({description: 'sys_id of an In progress update set. An application\'s Default set needs --default-set.', required: true}),
  }
  static description = `Saves apps.current_app (the set's application), sys_update_set and updateSetForScope<application>, so the
next session, background script or Table API write captures into this set. Keep "previous" from the result
and pass it to nex update-set restore when the work is done. A set that is not In progress is refused.

An application's Default set is refused unless --default-set is given. A Default is where changes land when
no set was chosen: it is not completed or moved to another instance, so work captured there stays behind
when your set ships. Pass --default-set only to go back to a Default on purpose, as nex update-set restore does.

The preferences are saved by a background script, so --read-only and --deny-execute refuse this command.
nex update-set current shows the working set without changing it.`
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json', description: 'Make a set the working set and keep "previous" from the result'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --default-set', description: 'Go back to an application\'s Default set'},
  ]
  static flags = {
    'default-set': Flags.boolean({
      description: 'Accept an application\'s Default update set. Default: refuse it, because work captured in a Default stays behind when your set ships.',
      required: false,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['switch update set', 'set current update set', 'working set', 'select update set', 'default update set'],
    output: '{current{application, updateSet}, previous{application, updateSet}, updateSet{sysId, name, state, application, isDefault}}',
    seeAlso: ['update-set current', 'update-set restore', 'update-set create', 'update-set complete'],
    useFor: [
      'making an update set the one my changes are captured in',
      'switching to a set of another application (its application becomes current too)',
      'starting work on a story in its own set',
    ],
    useInstead: [
      {command: 'update-set current', for: 'seeing which set is current: it changes nothing'},
      {command: 'update-set restore', for: 'going back to the working set you had before: it takes the "previous" pair and falls back to the Default when that set has closed'},
      {command: 'update-set create', for: 'a set that does not exist yet: create it, then use it'},
      {command: 'scope set', for: 'switching the current application only, with no update set chosen'},
    ],
  }
  static summary = 'Make an update set your working set, for every later session, and read it back.'
  protected workingSetAction = 'use'

  public async run(): Promise<UseUpdateSetResult> {
    const display = new WorkingSetDisplayService()
    // Core refuses a Default unless told to take it; without the flag the call is the plain one.
    const options = this.flags?.['default-set'] ? [{allowDefault: true}] : []
    const result = await new WorkingSetManager(this.instance).useUpdateSet(this.args.set, ...options)
    const safe = {current: result.current, previous: result.previous, updateSet: display.summary(result.updateSet)}
    if (!this.jsonEnabled()) for (const line of display.used(safe)) this.log(line)
    return safe
  }
}
