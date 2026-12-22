 
import { Flags } from '@oclif/core'
import { AttachmentManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { AttachmentDisplayService } from '../../services/attachment-display.service.js'

export class List extends AuthenticatedCommand<typeof List> {

  static args = {
  }
static description = 'Returns the sys_attachment records of one record, named by --table and --record-id (its sys_id, not its ' +
    'number). At most --limit are returned (20 by default), in no particular order. The instance does not report ' +
    'how many the record has in all and there is no --offset, so a result that reaches --limit says that more ' +
    'may exist, under the list and as more in --json: raise --limit to see them.\n\n' +
    'This is metadata only: the contents of the files are not downloaded.\n\n' +
    'Text output shows the file name, sys_id, content type and size in bytes of each. --json returns ' +
    '{attachments[], total, limit, more}: total is the number returned, not the number the record has, and each ' +
    'attachment is the whole sys_attachment record.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --table incident --record-id abc123',
      description: 'List attachments on an incident',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -t incident -r abc123 --limit 50 --json',
      description: 'List up to 50 attachments as JSON',
    },
  ]
static flags = {
    'limit': Flags.integer({
      default: 20,
      description: 'Maximum number of attachments to return, 1 or more. Default 20',
      min: 1,
      required: false,
    }),
    'record-id': Flags.string({
      char: 'r',
      description: 'sys_id of the record the files are attached to (not its number)',
      required: true,
    }),
    'table': Flags.string({
      char: 't',
      description: 'Table of the record the files are attached to',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['attachments', 'attached files', 'documents', 'sys_attachment'],
    output: '{total, limit, more, attachments[{sys_id, file_name, content_type, size_bytes, table_name, table_sys_id, ...}]}: total is the number returned; more is true when the read stopped at --limit',
    seeAlso: ['attachment get', 'attachment upload', 'task find'],
    useFor: [
      'which files are attached to a record',
      'the sys_id, type and size of an attachment on a record',
    ],
    useInstead: [
      {command: 'attachment get', for: 'one attachment when you have its own sys_id'},
      {command: 'task find', for: 'the sys_id of a task when you have only its number; --record-id takes a sys_id'},
      {command: 'query', for: 'attachments across many records (query sys_attachment)'},
    ],
  }
static summary = 'List the files attached to a record: file name, sys_id, content type and size.'

  async run(): Promise<void> {
    const { flags } = await this.parse(List)
    const displayService = new AttachmentDisplayService()

    try {
      const attachmentMgr = new AttachmentManager(this.instance)
      const table = flags.table as string
      const recordId = flags['record-id'] as string
      const limit = flags.limit as number

      this.log(`Fetching attachments for ${table}/${recordId}...`)
      const attachments = await attachmentMgr.listAttachments({
        limit,
        recordSysId: recordId,
        tableName: table,
      })

      const lines = displayService.formatAttachmentList(attachments, flags.json ?? false, {limit})
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when listing attachments.", error as Error)
      this.error(error as Error)
    }
  }
}
