import {Flags} from '@oclif/core'
import {RecordHistoryReader, type RecordHistoryResult} from '@sonisoft/now-sdk-ext-core'

import {clean, limitFlag, RecordCommand, recordFlags, sinceFlag} from '../../common/record-command.js'

export default class RecordHistory extends RecordCommand<typeof RecordHistory> {
  static description = `Show the field changes of a record from the audit log, newest first, also for a deleted record. Read-only.

Values are raw and times are UTC. No rows does not prove nothing changed; the output says why.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -t incident -s 0123456789abcdef0123456789abcdef --field state --since 7d --auth dev',
  ]
  static flags = {
    ...recordFlags,
    field: Flags.string({char: 'f', description: 'Only changes of this field.'}),
    limit: limitFlag(),
    since: sinceFlag,
  }

  public async run(): Promise<RecordHistoryResult> {
    const {field, limit, since, table} = this.flags
    this.requireSysId(this.flags['sys-id'])
    const result = await new RecordHistoryReader(this.instance).history({field, limit, since, sysId: this.flags['sys-id'], table})
    if (!result.record.exists) this.print('The record does not exist now.')
    for (const change of result.changes) this.print(`${clean(change.changedOn)}  ${clean(change.user)}  ${clean(change.field)}: ${clean(change.oldValue)} -> ${clean(change.newValue)}${change.reason ? `  (${clean(change.reason)})` : ''}`)
    this.print(...result.notes, ...(result.hasMore ? ['There are more; raise --limit or narrow the search.'] : []))
    return result
  }
}
