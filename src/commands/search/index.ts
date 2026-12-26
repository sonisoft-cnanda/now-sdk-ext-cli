 
import { Flags } from '@oclif/core'
import { CodeSearch } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

export class Search extends AuthenticatedCommand<typeof Search> {

  static args = {
  }
static description = 'Searches the code fields of the tables in the instance\'s code search (script includes, business rules, UI ' +
    'pages and so on) for --term, and returns one result for each record field that matched: the table, the name of ' +
    'the record, the field, and the matching lines with their line numbers. A result has no sys_id; find the record ' +
    'with nex query on that table and name.\n\n' +
    'The flags select one of three searches:\n' +
    '  neither --scope nor --table    every application scope; the instance chooses the search group\n' +
    '  --scope                        only the files of that application\n' +
    '  --table with --search-group    only that table, in that search group; --scope is then ignored\n' +
    '--table and --search-group work only together: either one alone is ignored, with no error. --search-group takes ' +
    'the name of a group, as nex search groups lists them.\n\n' +
    '--limit has no default: when omitted, no limit is sent and the instance applies its own. It is sent only in ' +
    'the first search above, and is ignored with --scope or --table.\n\n' +
    'Text output shows the name, table and field of each result, not the matching lines. --json has the lines, as ' +
    'an array of results.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --term "GlideRecord"',
      description: 'Search for a term across the entire instance',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --term "getValue" --scope x_my_app',
      description: 'Search within a specific application scope',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --term "initialize" --search-group "Script Includes" --table sys_script_include',
      description: 'Search within a specific table and search group',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --term "GlideRecord" --limit 10 --json',
      description: 'Search with a result limit and JSON output',
    },
  ]
static flags = {
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of results. No default: none is sent when omitted. Ignored with --scope or --table',
      required: false,
    }),
    'scope': Flags.string({
      char: 's',
      description: 'Application scope name to search within, such as x_my_app. Omitted: every scope',
      required: false,
    }),
    'search-group': Flags.string({
      char: 'g',
      description: 'Name of the search group to search within. Used only together with --table',
      required: false,
    }),
    'table': Flags.string({
      description: 'Table name to search within. Used only together with --search-group',
      required: false,
    }),
    'term': Flags.string({
      char: 't',
      description: 'Text to look for in platform code',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['code search', 'grep', 'find in scripts', 'where is this used', 'script include', 'business rule', 'references to a function'],
    output: '[{table, tableLabel, name, field, fieldLabel, matchCount, firstMatchLine, firstMatchContext, lineMatches[{line, context}]}]',
    seeAlso: ['search groups', 'search tables', 'search add-table', 'behavior'],
    useFor: [
      'which scripts mention a function, a table or a field name',
      'where a script include or an API is called from',
      'searching the code of one application for a term',
    ],
    useInstead: [
      {command: 'query', for: 'data records (incidents, users): this searches code, not the contents of records'},
      {command: 'behavior', for: 'the rules and scripts attached to one table, when you have no text to search for'},
      {command: 'query syslog', for: 'text in system log messages'},
      {command: 'record references', for: 'the records that point at one record; scripts that mention it are only part of that'},
    ],
  }
static summary = 'Search the text of scripts on the instance (code search). It does not search data records.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Search)
    const displayService = new CodeSearchDisplayService()

    try {
      const codeSearch = new CodeSearch(this.instance)

      let results: any

      const jsonOutput = flags.json ?? false

      if (!isNilOrEmpty(flags.table) && !isNilOrEmpty(flags['search-group'])) {
        // Search within a specific table and search group
        this.log(`Searching for "${flags.term}" in table "${flags.table}" (group: ${flags['search-group']})...`)
        results = await codeSearch.searchInTable(flags.term, flags.table as string, flags['search-group'] as string)

        const lines = displayService.formatSearchResults(Array.isArray(results) ? results : [results], jsonOutput)
        for (const line of lines) {
          jsonOutput ? console.log(line) : this.log(line)
        }
      } else if (isNilOrEmpty(flags.scope)) {
        // Global search
        this.log(`Searching for "${flags.term}"...`)
        results = await codeSearch.search({ limit: flags.limit, term: flags.term })

        const lines = displayService.formatSearchResults(results, jsonOutput)
        for (const line of lines) {
          jsonOutput ? console.log(line) : this.log(line)
        }
      } else {
        // Search within an application scope
        this.log(`Searching for "${flags.term}" in scope "${flags.scope}"...`)
        results = await codeSearch.searchInApp(flags.term, flags.scope as string)

        const lines = displayService.formatSearchResults(results, jsonOutput)
        for (const line of lines) {
          jsonOutput ? console.log(line) : this.log(line)
        }
      }
    } catch (error) {
      this._logger.error("Error occurred when executing code search.", error as Error)
      this.error(error as Error)
    }
  }
}
