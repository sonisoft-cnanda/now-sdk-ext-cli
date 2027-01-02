import { Flags } from '@oclif/core'
import { BEHAVIOR_CATEGORIES, TableBehaviorDiscovery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { behaviorFlags, behaviorOptions } from '../../common/behavior-flags.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { tableHints, writeHints } from '../../common/hints.js'
import { tableArg } from '../../common/table-arg.js'
import { BehaviorDisplayService } from '../../services/behavior-display.service.js'

/** Discover configuration that can affect a table, including optional detail immediately. */
/** What each point of --when is stored as in sys_script.when. */
const WHEN_STORED: Record<string, string[]> = {after: ['after'], async: ['async_always', 'async'], before: ['before'], display: ['before_display']}

export class Behavior extends AuthenticatedCommand<typeof Behavior> {
  static args = {table: tableArg}
  static description = 'Returns the configuration that can act on a table, by category: business_rules, client_scripts, ui_actions, ' +
    'ui_policies, data_policies, workflows, flows and state_models. Active items are returned, including those that ' +
    'apply from a parent table; --no-include-inherited leaves those out and --include-inactive adds inactive and ' +
    'draft ones. Business rules defined on the global table apply to every table and are left out unless ' +
    '--include-global is given: an out-of-box instance has about 70, nearly all of which only define functions. ' +
    'Conditions describe configuration, not a prediction of execution: nothing is evaluated.\n\n' +
    'Each category returns up to --limit items (50 by default, 200 at most). When more remain, the category carries ' +
    'a cursor: pass it back with --cursor and that one --category. The whole response is held to --max-bytes (65536 ' +
    'by default); what does not fit is left out with a warning and a reference to fetch with nex behavior details. ' +
    'Select categories and details to control output size.\n\n' +
    'Script bodies, flow definitions and dependencies are left out unless asked for with --details. Text output ' +
    'prints the configuration of each item as a line of JSON; --json returns one document.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --json',
    '<%= config.bin %> <%= command.id %> --table change_request --category business_rules --details scripts --json',
  ]
  static flags = {
    ...behaviorFlags,
    category: Flags.option({ description: 'Category to inspect; repeat to select several, default all', multiple: true, options: BEHAVIOR_CATEGORIES })(),
    cursor: Flags.string({ description: 'Continuation token; requires exactly one --category and the same filters' }),
    'include-global': Flags.boolean({ allowNo: true, description: 'Items defined on the global table, which apply to every table. --include-global adds the business rules on it; --no-include-global leaves out its UI actions too. Default: UI actions on global are returned, business rules on global are not' }),
    'include-inactive': Flags.boolean({ default: false, description: 'Also list inactive items (each item carries active: true or false), and unpublished drafts where the category has them' }),
    'include-inherited': Flags.boolean({ allowNo: true, default: true, description: 'Include applicable ancestor behavior' }),
    limit: Flags.integer({ default: 50, description: 'Maximum items per category, 1 to 200', max: 200, min: 1 }),
    name: Flags.string({ description: 'Metadata name contains this text' }),
    'sys-id': Flags.string({ description: 'Metadata source sys_id to include; repeat for multiple records, 50 at most', multiple: true }),
    table: Flags.string({ char: 't', description: 'Table name. Also accepted as the first argument: nex behavior incident', required: true }),
    when: Flags.option({ description: 'Only business rules that run at this point: before, after, async or display. Repeat for several. Other kinds are not filtered', multiple: true, options: ['before', 'after', 'async', 'display'] as const })(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['business rule', 'business rules', 'client scripts', 'ui actions', 'ui policies', 'data policies', 'flows', 'workflows', 'triggers', 'automation', 'state model', 'table automation', 'before and after', 'async', 'display'],
    output: '{table, ancestors[], requestedDetails[], categories[{category, status, items[{name, active, inherited, table, scope, reference, configuration, scriptFields[], warnings[]}], warnings[], nextCursor}], dependencies[], warnings[], visibility}',
    seeAlso: ['behavior details', 'schema', 'acl list', 'flow definition'],
    useFor: [
      'which business rules, client scripts, UI actions or policies exist on a table',
      'why a field changes, or becomes mandatory or read-only, when a record is opened or saved',
      'which flows or workflows a table triggers',
      'the script of a rule on the table (--details scripts)',
    ],
    useInstead: [
      { command: 'behavior details', for: 'scripts or definitions of items you already hold references for; it skips the table scan' },
      { command: 'table', for: 'a first look at a table: its columns, access controls and form as well as what runs on it, at one line per item' },
      { command: 'schema', for: 'the columns of the table' },
      { command: 'acl list', for: 'access controls (who may read or write); they are not part of this output' },
      { command: 'search', for: 'every script that mentions a word, on any table' },
      { command: 'record references', for: 'what refers to one record, such as a group or a user, on any table' },
    ],
  }
  static positionalFlags = {table: true}
  static summary = 'List what acts on a table: business rules, client scripts, UI actions, policies, flows.'

  /** --cursor continues one category: said before a credential is looked for. It used to exit 1 after it. */
  protected checkInput(): void {
    const {category, cursor} = this.flags as {category?: string[]; cursor?: string}
    if (cursor && category?.length !== 1) {
      throw usageError('--cursor continues one category: give exactly one --category with it, and the same filters as the call that returned it.', [
        `${this.config.bin} behavior <table> --category business_rules --cursor <token>`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Behavior)
    const result = await new TableBehaviorDiscovery(this.instance).discoverTableBehavior(flags.table, {
      ...behaviorOptions(flags), categories: flags.category, cursors: flags.cursor && flags.category ? { [flags.category[0]]: flags.cursor } : undefined,
      ...(flags['include-global'] === undefined ? {} : { includeGlobal: flags['include-global'] }),
      includeInactive: flags['include-inactive'], includeInherited: flags['include-inherited'], limit: flags.limit, name: flags.name,
      sysIds: flags['sys-id'],
      // The stored values of sys_script.when, as the choice list has them: display is before_display, and async is
      // async_always, with the older, deprecated async kept because rules still carry it.
      ...(flags.when?.length ? { when: flags.when.flatMap(point => WHEN_STORED[point]) } : {}),
    })
    for (const line of new BehaviorDisplayService().format(result, flags.json)) {
      if (flags.json) process.stdout.write(`${line}\n`)
      else this.log(line)
    }

    writeHints([...tableHints('behavior', flags.table)])
  }
}
