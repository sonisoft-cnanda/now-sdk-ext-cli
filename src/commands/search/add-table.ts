 
import { Flags } from '@oclif/core'
import { CodeSearch } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

export class SearchAddTable extends AuthenticatedCommand<typeof SearchAddTable> {

  static args = {
  }
  static description = 'Creates one sn_codesearch_table record: the table, its searchable fields and the search group it joins.\n\n' +
    '--search-group takes the sys_id of the group here, which nex search groups shows; nex search and nex search ' +
    'tables take the group\'s name instead. The value is stored as given: nex does not look a name up, and does ' +
    'not check that the group, the table or the fields exist, or that the group already has the table. Check the ' +
    'result with nex search tables.\n\n' +
    'The text output prints a progress line and then the table, the fields and the sys_id of the new record. ' +
    '--json returns the record as the instance created it.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --table u_custom_script --search-fields script --search-group 0123456789abcdef0123456789abcdef',
      description: 'Add a custom table to a search group, by the group sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --table sys_ui_page --search-fields "html,client_script,processing_script" --search-group 0123456789abcdef0123456789abcdef',
      description: 'Add a table with several search fields',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --table u_custom_script --search-fields script --search-group 0123456789abcdef0123456789abcdef --json',
      description: 'Add a table and read the created record as JSON',
    },
  ]
static flags = {
    'search-fields': Flags.string({
      char: 'f',
      description: 'Comma-separated field names of the table to search, such as script or "html,client_script"',
      required: true,
    }),
    'search-group': Flags.string({
      char: 'g',
      description: 'sys_id of the search group to add the table to (nex search groups shows it), not its name',
      required: true,
    }),
    'table': Flags.string({
      char: 't',
      description: 'Name of the table to add to the search group, such as sys_ui_page',
      required: true,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['code search', 'search group', 'sn_codesearch_table', 'custom table', 'searchable fields'],
    output: '{sys_id, table, search_fields, search_group, ...}',
    seeAlso: ['search', 'search groups', 'search tables'],
    useFor: [
      'making code search cover the script fields of a custom table',
      'adding a table to a code search group',
    ],
    useInstead: [
      {command: 'search', for: 'searching code; this only changes what a search covers'},
      {command: 'search tables', for: 'seeing which tables a group already covers'},
      {command: 'search groups', for: 'the sys_id of the group, which --search-group takes here'},
    ],
  }
  static summary = 'Add a table and its script fields to a code search group, so that code search covers it.'

  async run(): Promise<void> {
    const { flags } = await this.parse(SearchAddTable)
    const displayService = new CodeSearchDisplayService()

    try {
      const codeSearch = new CodeSearch(this.instance)

      this.log(`Adding table "${flags.table}" to search group "${flags['search-group']}"...`)
      const result = await codeSearch.addTableToSearchGroup({
        search_fields: flags['search-fields'],
        search_group: flags['search-group'],
        table: flags.table,
      })

      const lines = displayService.formatAddTableResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when adding table to search group.", error as Error)
      this.error(error as Error)
    }
  }
}
