import {Flags} from '@oclif/core'
import {RecordHistoryReader, type RecordJournalResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {clean, limitFlag, RecordCommand, recordFlags} from '../../common/record-command.js'

export default class RecordJournal extends RecordCommand<typeof RecordJournal> {
  static description = 'Reads the journal entries (sys_journal_field) of the record, each with its time (UTC), its author, the ' +
    'field and the whole text. Without --field every journal field is returned.\n\n' +
    'Returns --limit entries (20 by default, 200 at most) and says when there are more; there is no time ' +
    'filter. The record must exist. When the record shows journal text but this user may not read the ' +
    'entries, the output says so.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --field work_notes --json',
  ]
  static flags = {
    ...recordFlags,
    field: Flags.string({char: 'f', description: 'Only this journal field, for example work_notes or comments.'}),
    limit: limitFlag(),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['comments', 'work notes', 'sys_journal_field', 'additional comments', 'notes', 'activity stream'],
    output: '{record{table, sysId}, entries[{sysId, element, createdOn, createdBy, value}], hasMore, notes[]}',
    seeAlso: ['record history', 'task find', 'task comment'],
    useFor: [
      'what people wrote on an incident or another task',
      'the latest work note, with its author and time',
    ],
    useInstead: [
      {command: 'record history', for: 'changes of fields such as state or assigned_to'},
      {command: 'record versions', for: 'earlier versions of a customization'},
      {command: 'task comment', for: 'adding a comment or a work note'},
    ],
  }
  static summary = 'Show the comments and work notes of one record, one entry each, newest first.'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
  }

  public async run(): Promise<RecordJournalResult> {
    const {field, limit, table} = this.flags
    const result = await new RecordHistoryReader(this.instance).journal({element: field, limit, sysId: this.flags['sys-id'], table})
    for (const entry of result.entries) this.print(`${clean(entry.createdOn)}  ${clean(entry.createdBy)}  ${clean(entry.element)}:`, ...entry.value.split(/\r\n?|\n/).map(line => `    ${clean(line)}`))
    this.print(...result.notes, ...(result.hasMore ? ['There are more; raise --limit.'] : []))
    return result
  }
}
