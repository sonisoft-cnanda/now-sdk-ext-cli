 
import { Errors, Flags } from '@oclif/core'
import { CodeSearch, type CodeSearchGroup } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { CodeSearchDisplayService } from '../../services/code-search-display.service.js'

/** How many groups an error lists as candidates. */
const CANDIDATES = 20

export class SearchAddTable extends AuthenticatedCommand<typeof SearchAddTable> {

  static args = {
  }
  static description = 'Creates one sn_codesearch_table record: the table, its searchable fields and the search group it joins.\n\n' +
    '--search-group takes the name of the group or its sys_id, as nex search groups shows them. The group is read ' +
    'first, and the record is created with its sys_id. A name or sys_id that no group has, or a name that several ' +
    'groups share, is refused before anything is written, with the groups to choose from; pass the sys_id when a ' +
    'name is shared.\n\n' +
    'nex does not check that the table or the fields exist, or that the group already has the table. Check the ' +
    'result with nex search tables.\n\n' +
    'The text output prints a progress line and then the table, the fields, the name and sys_id of the group and ' +
    'the sys_id of the new record. --json returns the record as the instance created it, where search_group is a ' +
    'reference to the group: {link, value}, value being its sys_id.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --table u_custom_script --search-fields script --search-group "Default Code Search Group"',
      description: 'Add a custom table to a search group, by the name of the group',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --table sys_ui_page --search-fields "html,client_script,processing_script" --search-group 0123456789abcdef0123456789abcdef',
      description: 'Add a table with several search fields, by the sys_id of the group',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --table u_custom_script --search-fields script --search-group "Default Code Search Group" --json',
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
      description: 'Name or sys_id of the search group to add the table to, as nex search groups shows them',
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
    output: '{sys_id, table, search_fields, search_group{link, value}, ...}',
    seeAlso: ['search', 'search groups', 'search tables'],
    useFor: [
      'making code search cover the script fields of a custom table',
      'adding a table to a code search group',
    ],
    useInstead: [
      {command: 'search', for: 'searching code; this only changes what a search covers'},
      {command: 'search tables', for: 'seeing which tables a group already covers'},
      {command: 'search groups', for: 'the names and sys_ids of the groups, which --search-group takes here'},
    ],
  }
  static summary = 'Add a table and its script fields to a code search group, so that code search covers it.'

  /** A flag given an empty value is refused before a credential is looked for; core would refuse it after. */
  protected checkInput(): void {
    const flags = this.flags as Record<string, unknown>
    for (const name of ['table', 'search-fields', 'search-group']) {
      const value = flags[name]
      if (typeof value === 'string' && value.trim() === '') {
        throw usageError(`--${name} was given an empty value.`, [
          `${this.config.bin} search add-table --table <table> --search-fields <field,field> --search-group <name or sys_id>`,
        ])
      }
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(SearchAddTable)
    const displayService = new CodeSearchDisplayService()
    const jsonOutput = flags.json ?? false

    try {
      const codeSearch = new CodeSearch(this.instance)

      // Core stores search_group as given, in a reference column. A name there is a reference to nothing, so the
      // group is found first and its sys_id is what is written.
      const group = await this.findGroup(codeSearch, flags['search-group'])

      this.log(`Adding table "${flags.table}" to search group "${group.name}" (${group.sys_id})...`)
      const result = await codeSearch.addTableToSearchGroup({
        search_fields: flags['search-fields'],
        search_group: group.sys_id,
        table: flags.table,
      })

      const lines = displayService.formatAddTableResult(result, jsonOutput, group)
      for (const line of lines) {
        jsonOutput ? console.log(line) : this.log(line)
      }
    } catch (error) {
      // A group that was not found or is ambiguous: already an error with the candidates. Nothing was written.
      if ((error as {candidates?: unknown}).candidates !== undefined) throw error
      this._logger.error("Error occurred when adding table to search group.", error as Error)
      this.error(error as Error)
    }
  }

  /**
   * The one search group that --search-group names, by sys_id or by exact name. Fails (exit 1), before
   * anything is written, when no group matches or when several groups share the name.
   */
  private async findGroup(codeSearch: CodeSearch, given: string): Promise<CodeSearchGroup> {
    // `^` separates the conditions of an encoded query; doubled, it is a caret in the value.
    const value = given.replaceAll('^', '^^')
    const found = await codeSearch.getSearchGroups({ encodedQuery: `sys_id=${value}^ORname=${value}` })

    // The instance decided what the query matched; only an exact match counts here.
    const bySysId = found.filter(group => group.sys_id === given.toLowerCase())
    if (bySysId.length === 1) return bySysId[0]

    const byName = found.filter(group => group.name === given)
    if (byName.length === 1) return byName[0]

    const {bin} = this.config
    if (byName.length > 1) {
      throw refusal(`${byName.length} code search groups are named "${given}". Nothing was written.\n${describeGroups(byName)}`, byName, [
        `Pass the sys_id of the one meant: ${bin} search add-table --search-group <sys_id> ...`,
      ])
    }

    // No such group: say which groups there are. This read is only for the message, so its failure is not reported.
    const all = await codeSearch.getSearchGroups().catch(() => [] as CodeSearchGroup[])
    const listed = all.length > 0 ? `\nThe code search groups on this instance:\n${describeGroups(all)}` : ''
    throw refusal(`No code search group has the name or sys_id "${given}". Nothing was written.${listed}`, all, [
      ...(all.length > 0 ? ['Pass one of these names or sys_ids as --search-group.'] : []),
      `${bin} search groups lists the groups with their names and sys_ids.`,
    ])
  }
}

/**
 * A failure that carries the groups to choose from, so that the --json error document has them as data. Exit 1,
 * not 2: whether a group exists is a fact about the instance, not about the command line.
 */
function refusal(message: string, groups: CodeSearchGroup[], suggestions: string[]): Error {
  const error = new Errors.CLIError(message, {exit: 1})
  return Object.assign(error, {candidates: groups.slice(0, CANDIDATES).map(group => ({name: group.name, sys_id: group.sys_id})), suggestions})
}

/** One line for each group: its sys_id, then its name, for the list of candidates in an error. */
function describeGroups(groups: CodeSearchGroup[]): string {
  const lines = groups.slice(0, CANDIDATES).map(group => {
    const description = typeof group.description === 'string' ? group.description.replaceAll(/\s+/g, ' ').trim() : ''
    return `  ${group.sys_id}  ${group.name}${description ? ` - ${description.length > 60 ? `${description.slice(0, 60)}…` : description}` : ''}`
  })
  if (groups.length > CANDIDATES) lines.push(`  and ${groups.length - CANDIDATES} more`)
  return lines.join('\n')
}
