 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class UpdateSet extends AuthenticatedCommand<typeof UpdateSet> {

  static args = {
  }
  static description = 'Returns up to --limit update sets (20 by default) from sys_update_set, each with its name, state and ' +
    'sys_id. No ordering is applied: add ^ORDERBYDESCsys_created_on to --query for newest first.\n\n' +
    'The total number of matching sets is not reported, and there is no --offset. A result that reaches --limit ' +
    'says that more sets may match, under the list and as more in --json: raise --limit, or narrow --query. In ' +
    '--json, total is the number returned, not the number that match.\n\n' +
    'States are stored in lower case: filter with state=in progress or state=complete. The application of a ' +
    'set is not shown; nex update-set current shows it for the current set, and nex query on sys_update_set ' +
    'returns any column.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'List update sets with default limit',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --query "state=in progress" --limit 50',
      description: 'List update sets with a custom query filter',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --json',
      description: 'List update sets with JSON output',
    },
  ]
  static flags = {
    'limit': Flags.integer({
      default: 20,
      description: 'Maximum number of update sets to return, 1 or more. Default 20',
      min: 1,
      required: false,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'Encoded query on sys_update_set, for example "state=in progress^nameLIKEstory"',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['update sets', 'sys_update_set', 'local update sets', 'captured changes'],
    output: '{total, limit, more, updateSets[{name, state, sys_id}]}: total is the number returned; more is true when the read stopped at --limit',
    seeAlso: ['update-set current', 'update-set inspect', 'update-set create'],
    useFor: [
      'finding an update set and its sys_id by name or state',
      'listing the update sets that are in progress',
    ],
    useInstead: [
      {command: 'update-set current', for: 'which update set is current now'},
      {command: 'update-set retrieved', for: 'sets that were loaded or retrieved from another instance'},
      {command: 'update-set inspect', for: 'what one update set holds'},
      {command: 'query', for: 'other columns of sys_update_set, such as application or who created it'},
    ],
  }
static summary = 'List update sets with their name, state and sys_id, filtered by an encoded query.'

  async run(): Promise<void> {
    const { flags } = await this.parse(UpdateSet)
    const displayService = new UpdateSetDisplayService()

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      this.log('Fetching update sets...')
      const results: any = await updateSetMgr.listUpdateSets({
        encodedQuery: flags.query,
        limit: flags.limit,
      })

      const sets = Array.isArray(results) ? results : []
      const lines = displayService.formatUpdateSetList(sets, flags.json ?? false, {limit: flags.limit})
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when listing update sets.", error as Error)
      this.error(error as Error)
    }
  }
}
