import {Flags} from '@oclif/core'
import {type FindReferencesResult, ReferenceFinder} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {clean, limitFlag, RecordCommand, recordFlags} from '../../common/record-command.js'
import {cancelOnInterrupt} from '../../common/script-run.js'

export default class RecordReferences extends RecordCommand<typeof RecordReferences> {
  static description = 'Searches every reference, list and document id field that the dictionary of the instance says can hold ' +
    'the record, and lists the records found with the fields that hold it. --where data (the default) ' +
    'searches data tables; --where configuration searches customizations instead, also conditions, templates ' +
    'and property values that hold the sys_id, and with --scripts their scripts.\n\n' +
    'It takes some hundred counts, a few at a time, usually less than a minute. --plan shows what would be ' +
    'searched and counts nothing. Ctrl-C stops the search and shows what was found so far. --limit is the ' +
    'number of records listed for each table (20 by default, 100 at most); the counts are complete.\n\n' +
    'PARTIAL in the output means that something was not searched: then "none found" does not mean none. List ' +
    'and text fields of tables with more than 100,000 records are skipped unless --include-large is given. ' +
    'Never searched, and listed at the end: logs, audit and update set contents, the steps of Flow Designer ' +
    'flows, places that hold the name of the record instead of its sys_id, and what you may not read.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_user_group --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table sys_user_group --sys-id 0123456789abcdef0123456789abcdef --where configuration --scripts',
  ]
  static flags = {
    ...recordFlags,
    'include-large': Flags.boolean({description: 'Also scan list and text fields of tables with more than 100,000 records. Without it they are skipped and reported.'}),
    limit: limitFlag(100),
    'max-counts': Flags.integer({default: 1500, description: 'Refuse a search that needs more counts than this, 1 to 5000.', max: 5000, min: 1}),
    plan: Flags.boolean({description: 'Only show what would be searched.'}),
    scripts: Flags.boolean({description: 'With --where configuration: also search script fields.'}),
    where: Flags.option({default: 'data' as const, description: 'Search data tables or customizations.', options: ['data', 'configuration'] as const})(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['where used', 'referenced by', 'dependencies', 'impact', 'related records', 'cascade'],
    output: '{record{table, sysId, label}, where, total, records[{table, sysId, label, via[]}], sources[{table, fields[], kind, status, count, reason}], counted, partial, stopped, notSearched[]}: sources holds the tables with a match and those not counted',
    seeAlso: ['search', 'behavior', 'bulk delete', 'record undelete'],
    useFor: [
      'what still points to a group, a user or a CI before it is deleted',
      'whether a record can be retired',
      'which rules or templates hold the sys_id of a record (--where configuration)',
    ],
    useInstead: [
      {command: 'search', for: 'scripts that mention a name or an API; this looks for the sys_id of one record'},
      {command: 'behavior', for: 'which rules, policies and flows run on a table; this finds what holds one record'},
      {command: 'bulk delete', for: 'what a delete would take with it (--preview-cascade), counted by table'},
      {command: 'schema', for: 'which columns of a table are references'},
    ],
  }
  static summary = 'Find the records that refer to one record, before you delete or retire it.'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
    if (this.flags.scripts && this.flags.where !== 'configuration') {
      throw usageError('--scripts needs --where configuration. Nothing was sent.', ['Add --where configuration, or leave --scripts out.'])
    }
  }

  public async run(): Promise<FindReferencesResult> {
    const {flags} = this
    if (!flags.plan) this.logToStderr('Searching; this can take a minute...')
    const result = await cancelOnInterrupt(line => this.logToStderr(line), signal => new ReferenceFinder(this.instance).findReferences({
      includeLarge: flags['include-large'], limit: flags.limit, maxCounts: flags['max-counts'], planOnly: flags.plan, scripts: flags.scripts, signal,
      sysId: flags['sys-id'], table: flags.table, where: flags.where,
    }), 'stopping the search')
    const {counted, partial, record, records, sources, stopped, total} = result
    this.print(`${clean(record.table)} ${clean(record.label)} (${record.sysId})`)
    if (flags.plan) {
      this.print(`Would count ${sources.length} table(s):`, ...sources.map(source => `  ${source.table}.${source.fields.join(', ')}`))
      return result
    }

    this.print(total === 0 ? `No reference found in ${counted} table(s).` : `Referred to ${total} time(s), in ${sources.filter(source => source.count).length} of ${counted} table(s) counted:`)
    for (const entry of records) this.print(`  ${clean(entry.table)}  ${clean(entry.label)}  (${entry.sysId})  via ${entry.via.join(', ')}`)
    for (const source of sources) {
      const listed = records.filter(entry => entry.via.some(via => via.startsWith(`${source.table}.`))).length
      if (source.count && source.count > listed) this.print(`  ${source.table}: ${source.count} in all, ${listed} shown${source.reason ? ` (${clean(source.reason)})` : ''}`)
    }

    if (partial) {
      const missed = sources.filter(source => source.status !== 'counted')
      this.print(`PARTIAL${stopped ? ` (${stopped === 'slow' ? 'stopped after several slow counts' : 'interrupted'})` : ''}: ${missed.length} table(s) were not counted.`,
        ...missed.slice(0, 20).map(source => `  ${source.table}: ${clean(source.reason ?? 'not reached')}`), ...(missed.length > 20 ? [`  and ${missed.length - 20} more; --json lists all`] : []))
    }

    this.print('Never searched:', ...result.notSearched.map(line => `  ${line}`))
    return result
  }
}
