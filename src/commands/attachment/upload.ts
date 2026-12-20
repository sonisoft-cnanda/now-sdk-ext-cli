 
import { Flags } from '@oclif/core'
import { AttachmentManager } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { AttachmentDisplayService } from '../../services/attachment-display.service.js'

export class Upload extends AuthenticatedCommand<typeof Upload> {

  static args = {
  }
static description = 'Uploads the file at --file and attaches it to the record --record-id (a sys_id, not a number) in --table, ' +
    'under the file name it has on disk. The content type is application/octet-stream unless --content-type gives ' +
    'one: nex does not work it out from the extension.\n\n' +
    'The whole file is read into memory before it is sent. --json returns the new sys_attachment record, with its ' +
    'sys_id.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --table incident --record-id abc123 --file ./report.pdf',
      description: 'Upload a PDF to an incident record',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -t incident -r abc123 -f ./data.csv --content-type text/csv',
      description: 'Upload a CSV with explicit content type',
    },
  ]
static flags = {
    'content-type': Flags.string({
      description: 'MIME content type of the file. Omitted: application/octet-stream',
      required: false,
    }),
    'file': Flags.string({
      char: 'f',
      description: 'Path to the file to upload',
      required: true,
    }),
    'record-id': Flags.string({
      char: 'r',
      description: 'sys_id of the record to attach the file to (not its number)',
      required: true,
    }),
    'table': Flags.string({
      char: 't',
      description: 'Table of the record to attach the file to',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['attach a file', 'upload', 'add attachment', 'document', 'sys_attachment'],
    output: '{sys_id, file_name, content_type, size_bytes, table_name, table_sys_id, ...}',
    seeAlso: ['attachment list', 'attachment get', 'task find'],
    useFor: [
      'attaching a file to an incident or to any other record',
      'adding a log, a screenshot or an export to a task',
    ],
    useInstead: [
      {command: 'xml import', for: 'loading the records in an XML file; this attaches the file and imports nothing from it'},
      {command: 'batch create', for: 'creating records from a JSON file'},
      {command: 'task find', for: 'the sys_id of a task when you have only its number; --record-id takes a sys_id'},
    ],
  }
static summary = 'Attach a local file to a record.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Upload)
    const displayService = new AttachmentDisplayService()

    try {
      const attachmentMgr = new AttachmentManager(this.instance)
      const table = flags.table as string
      const recordId = flags['record-id'] as string
      const file = flags.file as string
      const contentType = flags['content-type']

      this.log(`Reading file ${file}...`)
      const fileData = readFileSync(file)

      this.log(`Uploading ${path.basename(file)} to ${table}/${recordId}...`)
      const result = await attachmentMgr.uploadAttachment({
        contentType: contentType || 'application/octet-stream',
        data: fileData,
        fileName: path.basename(file),
        recordSysId: recordId,
        tableName: table,
      })

      const lines = displayService.formatUploadResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when uploading attachment.", error as Error)
      this.error(error as Error)
    }
  }
}
