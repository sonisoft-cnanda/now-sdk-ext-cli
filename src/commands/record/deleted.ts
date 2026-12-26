import {Flags} from '@oclif/core'
import {DeletedRecordManager, type ListDeletedResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {deletedRecordHints, writeHints} from '../../common/hints.js'
import {clean, limitFlag, RecordCommand, sinceFlag} from '../../common/record-command.js'

export default class RecordDeleted extends RecordCommand<typeof RecordDeleted> {
  static description = 'Reads the deletion log (sys_audit_delete): when each record was deleted, its table, sys_id, display ' +
    'value and who deleted it. The last column says "deleted", "back" when a record with that sys_id exists ' +
    'again, or "unknown" when its table cannot be read. "with related" means the delete recorded what it took ' +
    'with it, so nex record undelete --with-related can restore that too.\n\n' +
    'Returns --limit entries (20 by default, 200 at most) and says when there are more; there is no paging, ' +
    'so narrow the search with --since, --table, --by or --query. Pass the own class of the record as ' +
    '--table: incident, not task.\n\n' +
    'Needs the admin role. An empty list does not prove that nothing was deleted, and the output says why: ' +
    'tables that are not audited keep no entry, and a restored record loses its entry. The deleted field ' +
    'values are not shown.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --since 2h',
    '<%= config.bin %> <%= command.id %> --by abel.tuter --limit 50 --json',
  ]
  static flags = {
    by: Flags.string({description: 'User name of who deleted them.'}),
    limit: limitFlag(),
    query: Flags.string({char: 'q', description: 'An extra encoded query on sys_audit_delete.'}),
    since: sinceFlag,
    table: Flags.string({char: 't', description: 'Class of the deleted records.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['sys_audit_delete', 'recycle bin', 'deleted by', 'who deleted', 'undelete', 'recover'],
    output: '{query, records[{auditDeleteSysId, table, sysId, displayValue, deletedBy, deletedOn, back, backError, deleteRecovery{sysId, found, state, rollbackContext, recoverable}}], hasMore, visibility}: back is null when unknown; visibility only when nothing was found',
    seeAlso: ['record undelete', 'record history', 'query'],
    useFor: [
      'who deleted a record, and when',
      'the sys_id of a deleted record, to restore it',
      'what was deleted in the last hours',
    ],
    useInstead: [
      {command: 'query', for: 'records that exist; a deleted record is in no query on its own table, and a query on sys_audit_delete does not say whether the record is back or can be restored'},
      {command: 'record undelete', for: 'restoring one of them'},
      {command: 'record history', for: 'what was changed on a record before it was deleted'},
    ],
  }
  static summary = 'List deleted records, newest first, and whether each can be restored.'

  public async run(): Promise<ListDeletedResult> {
    const {by, limit, query, since, table} = this.flags
    const result = await new DeletedRecordManager(this.instance).listDeleted({deletedBy: by, limit, query, since, table})
    for (const record of result.records) {
      const back = record.back === null ? 'unknown' : record.back ? 'back' : 'deleted'
      this.print(`${clean(record.deletedOn)}  ${clean(record.table)} ${clean(record.sysId)}  ${clean(record.displayValue)}  by ${clean(record.deletedBy)}  ${back}${record.deleteRecovery?.recoverable ? ', with related' : ''}`)
    }

    if (result.visibility) this.print(result.visibility)
    if (result.hasMore) this.print('More were deleted; raise --limit or narrow the search.')
    writeHints(deletedRecordHints(result.records, this.connection()))
    return result
  }
}
