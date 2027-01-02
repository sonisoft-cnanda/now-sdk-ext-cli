import {Flags} from '@oclif/core'
import {RecordHistoryReader, type RecordHistoryResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {writeHints} from '../../common/hints.js'
import {clean, limitFlag, RecordCommand, recordFlags, sinceFlag} from '../../common/record-command.js'

export default class RecordHistory extends RecordCommand<typeof RecordHistory> {
  static description = 'Reads the audit log (sys_audit), newest first. It also works for a deleted record, whose entries stay: ' +
    'pass its own class then (incident, not task).\n\n' +
    'Values are the stored ones, not labels, and times are UTC. Returns --limit changes (20 by default, 200 ' +
    'at most) and says when there are more; narrow with --field and --since.\n\n' +
    'No rows does not prove that nothing changed: only admins can read the audit log, only audited tables and ' +
    'fields are recorded, and changes made by import sets, update sets, XML imports and upgrades never are.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --field state --since 7d',
  ]
  static flags = {
    ...recordFlags,
    field: Flags.string({char: 'f', description: 'Only changes of this field.'}),
    limit: limitFlag(),
    since: sinceFlag,
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['audit', 'sys_audit', 'who changed', 'old value', 'field changes', 'activity'],
    output: '{record{table, sysId, exists}, changes[{sysId, changedOn, user, field, oldValue, newValue, reason}], hasMore, notes[]}',
    seeAlso: ['record journal', 'record versions', 'record deleted'],
    useFor: [
      'who changed a field on this record, and when',
      'what the value was before',
      'what happened to a record that is now deleted',
    ],
    useInstead: [
      {command: 'record journal', for: 'the text of comments and work notes'},
      {command: 'record versions', for: 'a customization such as a business rule or a script include: whole versions with a line-by-line comparison, which can be reverted'},
      {command: 'query', for: 'the values the record has now'},
    ],
  }
  static summary = 'Show the field changes of one record: when, who, the old and the new value.'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
  }

  public async run(): Promise<RecordHistoryResult> {
    const {field, limit, since, table} = this.flags
    const result = await new RecordHistoryReader(this.instance).history({field, limit, since, sysId: this.flags['sys-id'], table})
    if (!result.record.exists) this.print('The record does not exist now.')
    for (const change of result.changes) this.print(`${clean(change.changedOn)}  ${clean(change.user)}  ${clean(change.field)}: ${clean(change.oldValue)} -> ${clean(change.newValue)}${change.reason ? `  (${clean(change.reason)})` : ''}`)
    this.print(...result.notes, ...(result.hasMore ? ['There are more; raise --limit or narrow the search.'] : []))
    // A record that is gone: the audit log says what it was, and the deletion log whether it can come back.
    if (!result.record.exists) writeHints([`whether it can be restored: nex record undelete --table ${result.record.table} --sys-id ${result.record.sysId}${this.connection()} (it changes nothing without --yes)`])
    return result
  }
}
