import {Flags} from '@oclif/core'
import {DeletedRecordManager, type ListDeletedResult} from '@sonisoft/now-sdk-ext-core'

import {clean, limitFlag, RecordCommand, sinceFlag} from '../../common/record-command.js'

export default class RecordDeleted extends RecordCommand<typeof RecordDeleted> {
  static description = `List deleted records, newest first, and whether each can be restored.

Needs the admin role. An empty list proves nothing: the output says why. Pass the record's own class (incident,
not task). "with related" in the last column means the delete recorded its cascade: nex record undelete
--with-related can bring back what was deleted with the record.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --since 2h --auth dev',
    '<%= config.bin %> <%= command.id %> --by abel.tuter --limit 50 --json --auth dev',
  ]
  static flags = {
    by: Flags.string({description: 'User name of who deleted them.'}),
    limit: limitFlag(),
    query: Flags.string({char: 'q', description: 'An extra encoded query on sys_audit_delete.'}),
    since: sinceFlag,
    table: Flags.string({char: 't', description: 'Class of the deleted records.'}),
  }

  public async run(): Promise<ListDeletedResult> {
    const {by, limit, query, since, table} = this.flags
    const result = await new DeletedRecordManager(this.instance).listDeleted({deletedBy: by, limit, query, since, table})
    for (const record of result.records) {
      const back = record.back === null ? 'unknown' : record.back ? 'back' : 'deleted'
      this.print(`${clean(record.deletedOn)}  ${clean(record.table)} ${clean(record.sysId)}  ${clean(record.displayValue)}  by ${clean(record.deletedBy)}  ${back}${record.deleteRecovery?.recoverable ? ', with related' : ''}`)
    }

    if (result.visibility) this.print(result.visibility)
    if (result.hasMore) this.print('More were deleted; raise --limit or narrow the search.')
    return result
  }
}
