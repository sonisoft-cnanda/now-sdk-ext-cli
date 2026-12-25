import { Flags } from '@oclif/core'
import { isTableReadError, type TableFacetId, TableHierarchy, type TableMatch, TableProfile, type TableProfileResult, type TableSearchResult } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { tableArg } from '../../common/table-arg.js'
import { DEFAULT_MAX_BYTES, type NextCommand, TableDisplayService } from '../../services/table-display.service.js'

/** The parts of a table, in the order the brief lists them. */
export const TABLE_PARTS: TableFacetId[] = ['columns', 'business_rules', 'data_policies', 'acls', 'flows', 'workflows', 'ui_policies', 'client_scripts',
  'ui_actions', 'form', 'state_models']

/** How many tables a search lists. Core ranks up to 500 matches and returns the nearest. */
const SEARCH_LIMIT = 25

/** The --json document of nex table --search. */
export interface TableSearchDocument {
  next: NextCommand[]
  search: string
  tables: TableMatch[]
  total: number
  truncated: boolean
}

export default class Table extends AuthenticatedCommand<typeof Table> {
  static args = {table: tableArg}
  static description = 'Start here for anything about a table. One call returns what a record of the table is made of and what acts on it:\n\n' +
    '- where it sits: the tables it extends, its child tables, display field, scope and record count\n' +
    '- every column a record has, inherited ones included, each with its type, the table that defines it, its ' +
    'default, and its choice values when the list is short\n' +
    '- what runs on the server (business rules, data policies, access controls, flows, legacy workflows) and what ' +
    'runs only in a form (UI policies, client scripts, UI actions, the form layout), each with the table it is ' +
    'defined on\n\n' +
    'The output opens with WHAT EXISTS, a count of every part, so a part is never missed because it was not asked ' +
    'for; a part that could not be read says so and is never shown as 0. The lists follow at one line per item: ' +
    'conditions are cut to 100 characters and script bodies are not included. MORE, at the end, names the commands ' +
    'for those.\n\n' +
    'Business rules and UI actions defined on the global table apply to every table. They are counted and not ' +
    'listed, because there are many and they say little about this table: an out-of-box instance has about 70 ' +
    'global business rules, nearly all of which only define functions that other scripts call. ' +
    '--include-global lists them.\n\n' +
    'Only active items are listed unless --include-inactive is given. Conditions are shown as stored and are not ' +
    'evaluated. When the lists do not fit --max-bytes (28000 by default), parts are given room in this order: ' +
    'columns, business rules, data policies, UI policies, client scripts, flows, form, access controls, UI actions. ' +
    'A part that does not fit falls back to its count, with the command that lists it; no list is cut part-way. ' +
    'With more than 40 access controls the brief lists the table-level ones and counts the rest. ' +
    '--show returns the named parts in full and ignores the limit.\n\n' +
    'When you have a label and not the name, --search finds the table: nex table --search "Configuration Item" ' +
    'lists the tables whose name or label contains the text, with the name to use and the table each extends. ' +
    'A table name that is not found is searched for in the same way, and the nearest tables are suggested.'
  static enableJsonFlag = true
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> incident',
      description: 'Everything configured on a table',
    },
    {
      command: '<%= config.bin %> <%= command.id %> incident --show business_rules,data_policies',
      description: 'Two parts in full, with uncut conditions',
    },
    {
      command: '<%= config.bin %> <%= command.id %> incident --show business_rules --include-global',
      description: 'Business rules, including the ones defined for every table',
    },
    {
      command: '<%= config.bin %> <%= command.id %> incident --json',
      description: 'The same as one JSON document',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --search "Configuration Item"',
      description: 'Find a table by its label or part of its name',
    },
  ]
  static flags = {
    brief: Flags.boolean({default: false, description: 'Print the WHAT EXISTS counts only, without the lists'}),
    'include-global': Flags.boolean({default: false, description: 'Also list the business rules and UI actions defined on the global table, which apply to every table. Counted, not listed, otherwise'}),
    'include-inactive': Flags.boolean({default: false, description: 'Also list inactive rules, policies, scripts, actions and access controls'}),
    'max-bytes': Flags.integer({default: DEFAULT_MAX_BYTES, description: 'Limit of the text output in bytes, 2000 to 1000000. Parts that do not fit are counted, not listed', max: 1_000_000, min: 2000}),
    search: Flags.string({
      char: 's',
      description: 'Find tables by name or label instead of describing one: lists each match with its name, label and the table it extends',
    }),
    show: Flags.string({
      description: `Parts to return in full, comma-separated: ${TABLE_PARTS.join(', ')}, or all. Only these parts are read and listed`,
      multiple: true,
    }),
    table: Flags.string({char: 't', description: 'Table name. Also accepted as the first argument: nex table incident. Required unless --search is given'}),
    view: Flags.string({description: 'Form view by name, for example ess. Default: the Default view'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['describe', 'discover', 'table', 'schema', 'columns', 'fields', 'business rules', 'policies', 'acl', 'form', 'what runs on a table', 'inspect', 'overview'],
    output: 'With --search: {search, tables[{name, label, sysId, extends{name, label}, scope, extendable, matched}], total, truncated, next[]}. Otherwise: {table{name, label, ancestors[], children, displayField, scope, access}, records, facets[{id, title, runs, status, total, byTable[], summary, reason}], columns[], behavior[{category, name, table, inherited, reference, summary}], acls[], form{sections[]}, status, warnings[], next[{command, what}]}',
    seeAlso: ['behavior', 'schema', 'acl list', 'metadata choice get'],
    useFor: [
      'learning a table before changing it or writing code against it',
      'what must be true for a record to save: mandatory columns, data policies, rules that abort',
      'which business rules, policies, flows and access controls act on a table, and where each is defined',
      'the columns of a table including the ones it inherits',
      'finding a table\'s name from its label (--search)',
    ],
    useInstead: [
      {command: 'behavior', for: 'the script body of a rule, client script or UI action (--details scripts), or more than 200 items of one kind'},
      {command: 'query', for: 'the records in the table; this command reads configuration, not data'},
      {command: 'acl show', for: 'one access control in full, with its condition and script'},
    ],
  }
  static positionalFlags = {table: true}
  static summary = 'Describe a table in one call: columns, rules, policies, access controls, flows and form.'

  /** An unknown part, or neither a table nor a search, is a usage error whether or not there is a credential. */
  protected checkInput(): void {
    this.parts(this.flags.show)
    const {bin} = this.config
    const {search, table} = this.flags as {search?: string; table?: string}
    if (search !== undefined && table) {
      throw usageError('--search finds tables, so it is given without a table name.', [
        `Find tables: ${bin} table --search "${search}"`, `Describe one: ${bin} table ${table}`,
      ])
    }

    if (search !== undefined && search.trim() === '') {
      throw usageError('--search was given an empty value.', [`${bin} table --search "<part of a name or label>"`])
    }

    // As core's search has it: said here, before a credential is looked for.
    if (search !== undefined && (search.trim().length > 80 || /[\^\r\n]|^javascript:/i.test(search.trim()))) {
      throw usageError('--search takes 1 to 80 characters, without ^ or a line break.', [`${bin} table --search "<part of a name or label>"`])
    }

    if (search === undefined && !table) {
      throw usageError('Name a table, or search for one.', [
        `Usage: ${bin} table <table> [flags]`, `Example: ${bin} table incident`, `Find a table by its label: ${bin} table --search "<text>"`,
      ])
    }
  }

  public async run(): Promise<(TableProfileResult & {next: NextCommand[]}) | TableSearchDocument> {
    const {flags} = this
    const show = this.parts(flags.show)
    const display = new TableDisplayService()
    if (flags.search !== undefined) return this.search(flags.search, display)
    let profile: TableProfileResult
    try {
      // checkInput() has already refused a missing table.
      profile = await new TableProfile(this.instance).describe(flags.table as string, {
        ...(show.length > 0 ? {facets: show} : {}),
        // Only said when asked for: core counts what is on global and does not list it otherwise.
        ...(flags['include-global'] ? {includeGlobal: true} : {}),
        includeInactive: flags['include-inactive'],
        // The form of another view is all --view changes; say nothing about it to core otherwise.
        ...(flags.view ? {view: flags.view} : {}),
      })
    } catch (error) {
      if (!isTableReadError(error)) throw error
      // The table itself could not be resolved. Everything else degrades inside the profile.
      this.error(error.warning.message, {
        code: error.warning.code,
        exit: 1,
        suggestions: error.warning.code === 'not_found' ? await this.nearest(flags.table as string) : [],
      })
    }

    const options = {bin: this.config.bin, brief: flags.brief, maxBytes: flags['max-bytes'], show}
    if (!this.jsonEnabled()) for (const line of display.render(profile, options)) this.log(line)
    return {...profile, next: display.next(profile, options)}
  }

  /**
   * What to suggest when the table was not found: the tables whose name or label contains what was typed. A
   * label typed where a name belongs ("Configuration Item") is the common case. The search is only for the
   * message, so its own failure is not reported.
   */
  private async nearest(given: string): Promise<string[]> {
    const {bin} = this.config
    const fallback = [`Find a table by its label or part of its name: ${bin} table --search "<text>"`]
    try {
      const found = await new TableHierarchy(this.instance).search(given, {limit: 5})
      if (found.tables.length === 0) return fallback
      return [
        ...found.tables.map(table => `${bin} table ${table.name}   (${table.label})`),
        ...(found.total > found.tables.length ? [`All ${found.total}${found.truncated ? '+' : ''} matches: ${bin} table --search "${given}"`] : []),
      ]
    } catch {
      return fallback
    }
  }

  /** The parts named with --show, validated: an unknown part is a usage error that lists the valid ones. */
  private parts(values: string[] | undefined): TableFacetId[] {
    const named = (values ?? []).flatMap(value => value.split(',')).map(value => value.trim().toLowerCase().replaceAll('-', '_')).filter(Boolean)
    if (named.includes('all')) return [...TABLE_PARTS]
    const unknown = named.filter(value => !(TABLE_PARTS as string[]).includes(value))
    if (unknown.length > 0) {
      throw usageError(`${unknown.map(value => `"${value}"`).join(', ')} ${unknown.length === 1 ? 'is not a part' : 'are not parts'} of a table.`, [
        `Parts: ${TABLE_PARTS.join(', ')}`,
        `Example: ${this.config.bin} table incident --show business_rules,data_policies`,
      ])
    }

    return [...new Set(named)] as TableFacetId[]
  }

  /** nex table --search: the tables whose name or label contains the text. No match is a result, not a failure. */
  private async search(term: string, display: TableDisplayService): Promise<TableSearchDocument> {
    let found: TableSearchResult
    try {
      found = await new TableHierarchy(this.instance).search(term, {limit: SEARCH_LIMIT})
    } catch (error) {
      if (!isTableReadError(error)) throw error
      this.error(error.warning.message, {code: error.warning.code, exit: 1})
    }

    const document: TableSearchDocument = {next: display.searchNext(found, this.config.bin), search: found.term, tables: found.tables, total: found.total, truncated: found.truncated}
    if (!this.jsonEnabled()) for (const line of display.renderSearch(found, this.config.bin)) this.log(line)
    return document
  }
}
