import {Flags} from '@oclif/core'
import {type FindReferencesResult, ReferenceFinder} from '@sonisoft/now-sdk-ext-core'

import {clean, limitFlag, RecordCommand, recordFlags} from '../../common/record-command.js'
import {cancelOnInterrupt} from '../../common/script-run.js'

export default class RecordReferences extends RecordCommand<typeof RecordReferences> {
  static description = `Find what refers to a record, before you delete or retire it. Read-only.

Searches every reference, list and document id field that the instance's dictionary says can hold the record.
--where configuration searches customizations instead, also conditions and templates that hold the sys_id; with
--scripts their scripts. It takes some hundred counts, a few at a time, usually less than a minute. Ctrl-C stops
it and shows what was found so far.

PARTIAL in the output means that something was not searched: then "none found" does not mean none.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_user_group --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -t sys_user_group -s 0123456789abcdef0123456789abcdef --where configuration --scripts --auth dev',
  ]
  static flags = {
    ...recordFlags,
    'include-large': Flags.boolean({description: 'Also scan list and text fields of tables with more than 100,000 records.'}),
    limit: limitFlag(100),
    'max-counts': Flags.integer({default: 1500, description: 'Refuse a search that needs more counts than this.', max: 5000, min: 1}),
    plan: Flags.boolean({description: 'Only show what would be searched.'}),
    scripts: Flags.boolean({description: 'With --where configuration: also search script fields.'}),
    where: Flags.option({default: 'data' as const, description: 'Search data tables or customizations.', options: ['data', 'configuration'] as const})(),
  }

  public async run(): Promise<FindReferencesResult> {
    const {flags} = this
    this.requireSysId(flags['sys-id'])
    if (flags.scripts && flags.where !== 'configuration') this.error('--scripts needs --where configuration. Nothing was sent.', {exit: 2})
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
