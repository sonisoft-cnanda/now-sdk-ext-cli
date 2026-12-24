import {Flags} from '@oclif/core'
import {RecordHistoryReader, type RecordJournalResult} from '@sonisoft/now-sdk-ext-core'

import {clean, limitFlag, RecordCommand, recordFlags} from '../../common/record-command.js'

export default class RecordJournal extends RecordCommand<typeof RecordJournal> {
  static description = 'Show the comments and work notes of a record, one entry each, newest first. Times are UTC. Read-only.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table incident --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -t incident -s 0123456789abcdef0123456789abcdef --field work_notes --json --auth dev',
  ]
  static flags = {
    ...recordFlags,
    field: Flags.string({char: 'f', description: 'Only this journal field, for example work_notes or comments.'}),
    limit: limitFlag(),
  }

  public async run(): Promise<RecordJournalResult> {
    const {field, limit, table} = this.flags
    this.requireSysId(this.flags['sys-id'])
    const result = await new RecordHistoryReader(this.instance).journal({element: field, limit, sysId: this.flags['sys-id'], table})
    for (const entry of result.entries) this.print(`${clean(entry.createdOn)}  ${clean(entry.createdBy)}  ${clean(entry.element)}:`, ...entry.value.split(/\r\n?|\n/).map(line => `    ${clean(line)}`))
    this.print(...result.notes, ...(result.hasMore ? ['There are more; raise --limit.'] : []))
    return result
  }
}
