 
import { Flags } from '@oclif/core'
import { CodeSearch, type CodeSearchOptions } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

export class Search extends AuthenticatedCommand<typeof Search> {

  static args = {
  }
static description = 'Searches the code fields of the tables in the instance\'s code search (script includes, business rules, UI ' +
    'pages and so on) for --term, and returns one result for each record field that matched: the table, the name of ' +
    'the record, the field, and the matching lines with their line numbers. A result has no sys_id; find the record ' +
    'with nex query on that table and name.\n\n' +
    'The flags narrow the search and can be combined, with one exception:\n' +
    '  --scope          only the files of that application\n' +
    '  --search-group   only the tables of that group\n' +
    '  --table          only that table of the group\n' +
    '--table needs --search-group and is refused without it. --search-group takes the name of a group, as nex ' +
    'search groups lists them. With no --scope every application scope is searched; with no --search-group the ' +
    'instance chooses the group.\n\n' +
    '--limit is the maximum number of records and is sent with every search. It has no default: when omitted, no ' +
    'limit is sent and the instance applies its own. The search reports no total and has no --offset: when it ' +
    'returns --limit records or more, the text ends with a line saying more may match; --json is the array of ' +
    'results, one for each field that matched, so a record can count more than once.\n\n' +
    'Text output shows, for each result, the name, the table, the field, the number of matching lines and the first ' +
    'matching line with its line number, cut at 200 characters. --json has every matching line, as an array of ' +
    'results.'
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
      command: '<%= config.bin %> <%= command.id %> --term "GlideRecord" --scope x_my_app --limit 10 --json',
      description: 'Search one application with a result limit and JSON output',
    },
  ]
static flags = {
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of records, 1 or more. No default: when omitted the instance applies its own limit',
      required: false,
    }),
    'scope': Flags.string({
      char: 's',
      description: 'Application scope name to search within, such as x_my_app. Omitted: every scope',
      required: false,
    }),
    'search-group': Flags.string({
      char: 'g',
      description: 'Name of the search group to search within, as nex search groups lists them. Omitted: the instance chooses',
      required: false,
    }),
    'table': Flags.string({
      description: 'Table name to search within, such as sys_script_include. Needs --search-group',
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
      'finding scripts calling a script include or an API',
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

  /**
   * Core's search takes the term with any of a scope, a group, a table and a limit, and refuses one thing: a table
   * without a group. That is refused here, before a credential is looked for, and so are a flag given an empty
   * value and a limit below 1. A table without a group and an empty value used to be dropped without a word, and
   * the search ran over everything.
   */
  protected checkInput(): void {
    const flags = this.flags as {limit?: number; scope?: string; 'search-group'?: string; table?: string; term?: string}
    const bin = `${this.config.bin} search`
    // Checked here and not with the flag's `min`: a value the parser refuses leaves with exit code 1.
    if (flags.limit !== undefined && flags.limit < 1) {
      throw usageError(`--limit must be 1 or more; it was ${flags.limit}.`, ['Leave --limit out to have the instance apply its own limit.'])
    }

    for (const name of ['term', 'scope', 'search-group', 'table'] as const) {
      const value = flags[name]
      if (typeof value === 'string' && value.trim() === '') {
        throw usageError(`--${name} was given an empty value.`, [
          name === 'term' ? `Pass the text to look for: ${bin} --term "GlideRecord"` : `Pass a value for --${name}, or leave the flag out.`,
        ])
      }
    }

    if (flags.table && !flags['search-group']) {
      throw usageError(`--table needs --search-group: code search reads one table only as part of a search group.`, [
        `Pass both: ${bin} --term ${quoted(flags.term ?? '')} --table ${flags.table} --search-group "<group name>"`,
        `${bin} groups lists the group names; ${bin} tables --search-group "<group name>" lists the tables of one.`,
        'To search every table, leave --table out.',
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Search)
    const displayService = new CodeSearchDisplayService()
    const jsonOutput = flags.json ?? false

    try {
      const codeSearch = new CodeSearch(this.instance)

      // One call for every combination: each flag given becomes a parameter of the search, --limit included.
      // The scope and table searches used to go through core's searchInApp and searchInTable without the limit,
      // and --scope was dropped when a table was named.
      const options: CodeSearchOptions = { term: flags.term }
      const where: string[] = []
      if (flags['search-group']) {
        options.search_group = flags['search-group']
        where.push(`group "${flags['search-group']}"`)
      }

      if (flags.table) {
        options.table = flags.table
        where.unshift(`table "${flags.table}"`)
      }

      if (flags.scope) {
        options.current_app = flags.scope
        options.search_all_scopes = false
        where.push(`scope "${flags.scope}"`)
      }

      if (flags.limit !== undefined) {
        options.limit = flags.limit
        where.push(`limit ${flags.limit}`)
      }

      this.log(`Searching for "${flags.term}"${where.length > 0 ? ` (${where.join(', ')})` : ''}...`)
      const results = await codeSearch.search(options)

      const lines = displayService.formatSearchResults(results, jsonOutput, {limit: flags.limit})
      for (const line of lines) {
        jsonOutput ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when executing code search.", error as Error)
      this.error(error as Error)
    }
  }
}

/** A value as it would be typed in a shell, for a suggested command line. */
function quoted(value: string): string {
  return `"${value.replaceAll('"', String.raw`\"`)}"`
}
