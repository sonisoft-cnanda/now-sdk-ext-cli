 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {writeHints} from '../../common/hints.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class Create extends AuthenticatedCommand<typeof Create> {

  static args = {
  }
  static description = 'Include the ticket, what changes and why in --description. If omitted, add it at completion with --notes. Creates an In progress update set and returns its name, sys_id and state, and with --application its ' +
    'application. The new set is not made the working set: follow with nex update-set use.\n\n' +
    'With --application the set is created by a background script, because the Table API drops the ' +
    'application column. The application is read back and verified, the name is limited to 80 characters, and ' +
    'an In progress set of the same name in that application is refused. --read-only and --deny-execute ' +
    'refuse that path. Without --application the set is a Table API insert and takes the application the ' +
    'instance assigns.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --name "STORY-123 Incident priority" --description "STORY-123: Show priority on the incident form for triage."',
      description: 'Document the change for the reviewer',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "My Feature Set" --notes "Add priority to incident triage"',
      description: 'Use --notes as an alias for --description',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "My Feature Set" --application x_my_app --description "Add priority to the triage form"',
      description: 'Create within a specific application scope',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "STORY-123 Policy form" --application sn_compliance --description "STORY-123: Show the policy owner on the form"',
      description: 'Create a set for an installed Store application, then make it current with nex update-set use',
    },
  ]
  static flags = {
    'application': Flags.string({
      description: 'Scope: global, a sys_scope sys_id, or a scope name matching one active application. ' +
        'Runs a background script (--deny-execute refuses it) and verifies the scope after creation. ' +
        'Omit to let the instance assign the scope.',
      required: false,
    }),
    'description': Flags.string({
      aliases: ['notes'],
      char: 'd',
      description: 'Describe the ticket, change and purpose for review (alias: --notes).',
      required: false,
    }),
    'name': Flags.string({
      char: 'n',
      description: 'Name for the new update set (at most 80 characters with --application)',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['update set description', 'update set notes', 'new update set', 'sys_update_set', 'story', 'scoped application'],
    output: '{name, state, sys_id, application}',
    seeAlso: ['update-set use', 'update-set', 'scope'],
    useFor: [
      'a new update set for a story or change: use --description to say what changes and why',
      'a set that belongs to a scoped or Store application (--application)',
    ],
    useInstead: [
      {command: 'update-set use', for: 'making a set the working set (create does not switch to the new one)'},
      {command: 'update-set clone', for: "a new set that starts with a copy of another set's captured changes"},
    ],
  }
static summary = 'Create an update set with a description for review. Does not make it current.'

  protected checkInput(): void {
    if (this.flags.description !== undefined && !this.flags.description.trim()) throw usageError('Supply a nonblank update set description.')
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Create)
    const displayService = new UpdateSetDisplayService()

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      if (!(flags.json ?? false)) this.log(`Creating update set: ${flags.name}`)
      const result: any = await updateSetMgr.createUpdateSet({
        application: flags.application,
        description: flags.description,
        name: flags.name,
      })

      const lines = displayService.formatCreateResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      if (!flags.description) {
        writeHints(['No description supplied. Include the ticket, change and purpose in --notes when completing on this instance. See nex update-set complete --help.'])
      }
    } catch (error) {
      this._logger.error("Error occurred when creating update set.", error as Error)
      this.error(error as Error)
    }
  }
}
