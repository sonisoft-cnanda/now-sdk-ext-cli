 
import { Flags } from '@oclif/core'
import { CodeSearch } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

export class SearchTables extends AuthenticatedCommand<typeof SearchTables> {

  static args = {
  }
static description = 'Returns the tables that code search covers for the named search group: the name and label of each. ' +
    '--search-group takes the name of the group, as nex search groups lists them, not its sys_id.\n\n' +
    'Use it to choose a --table for nex search, or to check whether a custom table is covered. --json returns ' +
    '{group, tables[]}.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --search-group "Script Includes"',
      description: 'List tables in a search group',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --search-group "Business Rules" --json',
      description: 'List tables with JSON output',
    },
  ]
static flags = {
    'search-group': Flags.string({
      char: 'g',
      description: 'Name of the search group to list tables for (not its sys_id)',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['code search', 'search group', 'searchable tables', 'covered tables'],
    output: '{group, tables[{name, label}]}',
    seeAlso: ['search', 'search groups', 'search add-table'],
    useFor: [
      'which tables a code search covers',
      'choosing a --table for nex search',
      'checking whether a custom table is in code search',
    ],
    useInstead: [
      {command: 'search groups', for: 'the names of the groups; this command needs one'},
      {command: 'search', for: 'searching code; this only lists tables'},
      {command: 'query', for: 'every table on the instance (query sys_db_object); this lists only tables in code search'},
      {command: 'schema', for: 'the columns of a table'},
    ],
  }
static summary = 'List the tables that a code search group covers.'

  async run(): Promise<void> {
    const { flags } = await this.parse(SearchTables)
    const displayService = new CodeSearchDisplayService()

    try {
      const codeSearch = new CodeSearch(this.instance)

      this.log(`Retrieving tables for search group "${flags['search-group']}"...`)
      const tables = await codeSearch.getTablesForSearchGroup(flags['search-group'])

      const lines = displayService.formatTablesForGroup(tables, flags['search-group'], (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when retrieving tables for search group.", error as Error)
      this.error(error as Error)
    }
  }
}
