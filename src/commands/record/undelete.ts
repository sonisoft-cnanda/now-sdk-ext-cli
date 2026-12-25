import {Flags} from '@oclif/core'
import {type DeletedRecordAuditEntry, DeletedRecordManager, type RelatedUndeletePlan, type RelatedUndeleteResult, type UndeleteResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {clean, RecordCommand, recordFlags, yesFlag} from '../../common/record-command.js'
import {cancelOnInterrupt, timeoutFlag} from '../../common/script-run.js'

export default class RecordUndelete extends RecordCommand<typeof RecordUndelete> {
  static description = 'Without --yes nothing changes: the command shows the deletion it found and, with --with-related, what ' +
    'would be restored. Pass the own class of the record as --table: incident, not task.\n\n' +
    'With --yes the record alone comes back by default, without its attachments, the records its delete took ' +
    'with it, and the references the delete cleared. --with-related restores those too, but only when the ' +
    'delete recorded them: a delete by a script, a form or a list does, one through the Table API does not, ' +
    'and the platform keeps the recording for some days only.\n\n' +
    'Needs the admin role. A restore is an insert, so business rules run. Restoring the record alone needs ' +
    'write and execute permission and is cancelled at --timeout; --with-related needs write only and carries ' +
    'on by itself when --timeout passes. If the outcome is reported as unknown, check the record it names ' +
    'before trying again.\n\n' +
    'A record that exists again is refused, and so is one whose deletion cannot be read. nex has no undo for ' +
    'a restore.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --with-related --yes',
  ]
  static flags = {
    ...recordFlags,
    timeout: timeoutFlag('Seconds before a restore of the record alone is cancelled, or before nex stops following one with --with-related.', 240, 3600),
    'with-related': Flags.boolean({description: 'Also restore what the delete took with it.'}),
    yes: yesFlag('Restore.'),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['restore', 'recover', 'undelete', 'deleted record', 'sys_audit_delete', 'bring back'],
    output: 'without --yes: {sysId, table, documentKey, displayValue, deletedOn, deletedBy, deleteRecoverySysId, scope}, where documentKey is the sys_id of the record; with --with-related: {table, sysId, displayValue, operations[{table, operation, count}], total, ...}; with --yes also {restored, ...}',
    seeAlso: ['record deleted', 'exec rollback', 'record references'],
    useFor: [
      'bringing back a record that was deleted by mistake',
      'bringing back a record together with what its delete took with it',
    ],
    useInstead: [
      {command: 'record deleted', for: 'finding the table and sys_id of the deleted record first'},
      {command: 'exec rollback', for: 'undoing a whole script run that was recorded for rollback, not one record'},
      {command: 'record revert', for: 'a customization that still exists but was changed'},
    ],
  }
  static summary = 'Restore a deleted record with its sys_id; preview without --yes.'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
  }

  public async run(): Promise<DeletedRecordAuditEntry | RelatedUndeletePlan | RelatedUndeleteResult | UndeleteResult> {
    const {table, timeout, yes} = this.flags
    const sysId = this.flags['sys-id']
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
