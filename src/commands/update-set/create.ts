 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class Create extends AuthenticatedCommand<typeof Create> {

  static args = {
  }
  static description = 'Creates an In progress update set and returns its name, sys_id and state, and with --application its ' +
    'application. The new set is not made the working set: follow with nex update-set use.\n\n' +
    'With --application the set is created by a background script, because the Table API drops the ' +
    'application column. The application is read back and verified, the name is limited to 80 characters, and ' +
    'an In progress set of the same name in that application is refused. --read-only and --deny-execute ' +
    'refuse that path. Without --application the set is a Table API insert and takes the application the ' +
    'instance assigns.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --name "My Feature Set"',
      description: 'Create a new update set with a name',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "My Feature Set" --description "Update set for feature X"',
      description: 'Create with name and description',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "My Feature Set" --application x_my_app',
      description: 'Create within a specific application scope',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --name "STORY-123 Policy form" --application sn_compliance',
      description: 'Create a set for an installed Store application, then make it current with nex update-set use',
    },
  ]
  static flags = {
    'application': Flags.string({
      description: 'Application of the new set: global, a sys_scope sys_id, or a scope name matching one active application. The set\'s application is verified after creation.',
      required: false,
    }),
    'description': Flags.string({
      char: 'd',
      description: 'Description for the new update set',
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
    keywords: ['new update set', 'sys_update_set', 'story', 'scoped application'],
    output: '{name, state, sys_id, application}',
    seeAlso: ['update-set use', 'update-set', 'scope'],
    useFor: [
      'a new update set for a story or a change',
      'a set that belongs to a scoped or Store application (--application)',
    ],
    useInstead: [
      {command: 'update-set use', for: 'making a set the working set (create does not switch to the new one)'},
      {command: 'update-set clone', for: "a new set that starts with a copy of another set's captured changes"},
    ],
  }
static summary = 'Create an update set, optionally in a named application. Does not make it current.'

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
    } catch (error) {
      this._logger.error("Error occurred when creating update set.", error as Error)
      this.error(error as Error)
    }
  }
}
