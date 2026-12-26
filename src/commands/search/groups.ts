 
import { CodeSearch } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

export class SearchGroups extends AuthenticatedCommand<typeof SearchGroups> {

  static args = {
  }
static description = 'Returns the code search groups of the instance (sn_codesearch_search_group records), 100 at most: the name, ' +
    'sys_id and description of each. A group is a named set of tables that code search covers. Its name is the ' +
    'value that nex search --search-group and nex search tables take; nex search add-table takes the name or the ' +
    'sys_id.\n\n' +
    '--json returns the records as an array, with every column of the record.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'List all search groups',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --json',
      description: 'List search groups with JSON output',
    },
  ]
static flags = {
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['code search', 'search group', 'sn_codesearch'],
    output: '[{sys_id, name, description, ...}]',
    seeAlso: ['search', 'search tables', 'search add-table'],
    useFor: [
      'the search group names to pass to nex search --search-group',
      'which code search groups an instance has',
    ],
    useInstead: [
      {command: 'search', for: 'searching code; this only lists the groups'},
      {command: 'search tables', for: 'the tables that one group covers'},
    ],
  }
static summary = 'List the code search groups on the instance, by name.'

  async run(): Promise<void> {
    const { flags } = await this.parse(SearchGroups)
    const displayService = new CodeSearchDisplayService()

    try {
      const codeSearch = new CodeSearch(this.instance)

      this.log('Retrieving search groups...')
      const groups = await codeSearch.getSearchGroups()

      const lines = displayService.formatSearchGroups(groups, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when retrieving search groups.", error as Error)
      this.error(error as Error)
    }
  }
}
