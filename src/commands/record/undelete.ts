import {Flags} from '@oclif/core'
import {type DeletedRecordAuditEntry, DeletedRecordManager, type RelatedUndeletePlan, type RelatedUndeleteResult, type UndeleteResult} from '@sonisoft/now-sdk-ext-core'

import {clean, RecordCommand, recordFlags, yesFlag} from '../../common/record-command.js'
import {cancelOnInterrupt, timeoutFlag} from '../../common/script-run.js'

export default class RecordUndelete extends RecordCommand<typeof RecordUndelete> {
  static description = `Restore a deleted record, with its sys_id.

Without --yes only shows what would be restored. The record alone comes back without its attachments, the records
its delete took with it, and the references it cleared. --with-related restores those too, but only when the
delete recorded them: a delete by a script, a form or a list does, one through the Table API does not, and the
platform keeps the recording for some days only.

Needs the admin role. A restore is an insert, so business rules run.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -t incident -s 0123456789abcdef0123456789abcdef --with-related --yes --auth dev',
  ]
  static flags = {
    ...recordFlags,
    timeout: timeoutFlag('Seconds before a restore of the record alone is cancelled, or before nex stops following one with --with-related.', 240, 3600),
    'with-related': Flags.boolean({description: 'Also restore what the delete took with it.'}),
    yes: yesFlag('Restore.'),
  }

  public async run(): Promise<DeletedRecordAuditEntry | RelatedUndeletePlan | RelatedUndeleteResult | UndeleteResult> {
    const {table, timeout, yes} = this.flags
    const sysId = this.flags['sys-id']
    this.requireSysId(sysId)
    const timeoutMs = timeout! * 1000
    const manager = new DeletedRecordManager(this.instance)
    const entry = await manager.findDeleted(table, sysId)
    this.print(`${clean(entry.table)} ${sysId}  ${clean(entry.displayValue)}, deleted ${clean(entry.deletedOn)} UTC by ${clean(entry.deletedBy)}`)
    if (this.flags['with-related']) {
      const plan = await manager.previewUndeleteWithRelated(entry)
      this.print(`To restore: ${plan.total} recorded operation(s)`, ...plan.operations.map(operation => `  ${clean(operation.table)}: ${operation.count} ${clean(operation.operation)}`))
      if (!yes) {
        this.print('Preview only; nothing was changed. Add --yes to restore.')
        return plan
      }

      const result = await this.change(() => cancelOnInterrupt(line => this.note(line), signal => manager.undeleteWithRelated(plan, {signal, timeoutMs}),
        'no longer following the restore, which carries on on the instance'))
      this.print('Restored, with everything recorded; read back.')
      return result
    }

    if (!yes) {
      this.print(`Preview only; nothing was changed. Add --yes to restore the record alone${entry.deleteRecoverySysId ? ', or see --with-related' : ''}.`)
      return entry
    }

    const result = await this.change(() => cancelOnInterrupt(line => this.note(line), signal => manager.undelete(entry, {signal, timeoutMs}), 'cancelling the restore on the instance'))
    this.print('Restored; read back. Attachments and related records were not restored.')
    return result
  }
}
