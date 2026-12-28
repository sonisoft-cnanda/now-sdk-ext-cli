import {Args, Flags} from '@oclif/core'
import {type UpdateSetSummary, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {WorkingSetCommand} from '../../common/working-set-command.js'
import {WorkingSetDisplayService} from '../../services/working-set-display.service.js'

export default class UpdateSetComplete extends WorkingSetCommand<typeof UpdateSetComplete> {
  static args = {
    set: Args.string({description: 'sys_id of the In progress, non-Default set to complete.', required: true}),
  }
  static description = `Review the description with nex update-set inspect. If missing, use --notes to document the ticket,
change and purpose. This replaces the description, not appends to it. Omit it to preserve existing text.
The state and supplied description are written together and read back. If verification fails, inspect
before retrying: the set may already be Complete.

Refused unless the set holds exactly --expected-captures captures, all of the set's own application, one per
record, and no other user is working in it. Complete a set as soon as its change is proven: an open set
that is anyone's current set keeps capturing their changes. Restore your working set afterwards with
nex update-set restore. For more work later, reopen the set in the UI only if neither it nor its batch base
has ever been retrieved by another instance or exported; if unsure, treat it as left and use a new set
(update-sets skill: Complete early, reopen deliberately).

A Default set and a set that is not In progress are refused. nex update-set inspect counts the captures.`
  static examples = ['<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --expected-captures 3 --notes "STORY-123: Show incident priority for triage."',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --expected-captures 3']
  static flags = {
    description: Flags.string({aliases: ['notes'], char: 'd', description: 'Set or replace the update set description (alias: --notes). Omit to keep the current text.'}),
    'expected-captures': Flags.integer({description: 'The number of captures you reviewed in the set.', min: 0, required: true}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['completion notes', 'update set description', 'update set notes', 'close update set', 'finish', 'mark complete', 'state'],
    output: '{sysId, name, state, application, isDefault}',
    seeAlso: ['update-set inspect', 'update-set restore', 'update-set export'],
    useFor: [
      'closing an update set once its change is proven',
      'marking a set Complete so that it can be exported',
    ],
    useInstead: [
      {command: 'update-set inspect', for: 'counting the captures first (--expected-captures must match)'},
      {command: 'update-set move-capture', for: 'a capture that belongs in another set, before completing'},
      {command: 'update-set export', for: 'the XML of a set that is already Complete'},
      {command: 'update-set commit', for: 'applying a set on another instance after it was moved there'},
    ],
  }
  static summary = 'Complete a reviewed update set and optionally set its description with --notes.'
  protected workingSetAction = 'complete'

  protected checkInput(): void {
    if (this.flags.description !== undefined && !this.flags.description.trim()) throw usageError('Supply a nonblank description or omit --notes to keep the existing text.')
  }

  public async run(): Promise<UpdateSetSummary> {
    const display = new WorkingSetDisplayService()
    const result = display.summary(await new WorkingSetManager(this.instance).completeUpdateSet(this.args.set, {description: this.flags.description, expectedCaptures: this.flags['expected-captures']}))
    if (!this.jsonEnabled()) for (const line of display.completed(result)) this.log(line)
    return result
  }
}
