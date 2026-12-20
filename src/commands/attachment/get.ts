 
import { Flags } from '@oclif/core'
import { AttachmentManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { AttachmentDisplayService } from '../../services/attachment-display.service.js'

export class Get extends AuthenticatedCommand<typeof Get> {

  static args = {
  }
static description = 'Returns the sys_attachment record with the given sys_id: file name, content type, size in bytes, and the ' +
    'table and sys_id of the record it is attached to. It fails when no attachment has that sys_id.\n\n' +
    'This is metadata only: the file itself is not downloaded. --json returns the whole record.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --sys-id att123',
      description: 'Get attachment metadata by sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -s att123 --json',
      description: 'Get attachment metadata as JSON',
    },
  ]
static flags = {
    'sys-id': Flags.string({
      char: 's',
      description: 'sys_id of the attachment (the sys_attachment record), not of the record it is attached to',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['attachment', 'attached file', 'sys_attachment', 'file metadata'],
    output: '{sys_id, file_name, content_type, size_bytes, table_name, table_sys_id, ...}',
    seeAlso: ['attachment list', 'attachment upload'],
    useFor: [
      'the file name, content type and size of one attachment',
      'which record an attachment belongs to',
    ],
    useInstead: [
      {command: 'attachment list', for: 'the attachments of a record, when you do not have an attachment sys_id'},
    ],
  }
static summary = 'Show the metadata of one attachment by sys_id: file name, type, size and its record.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Get)
    const displayService = new AttachmentDisplayService()

    try {
      const attachmentMgr = new AttachmentManager(this.instance)
      const sysId = flags['sys-id'] as string

      this.log(`Fetching attachment ${sysId}...`)
      const attachment = await attachmentMgr.getAttachment(sysId)

      const lines = displayService.formatAttachmentDetail(attachment, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when fetching attachment.", error as Error)
      this.error(error as Error)
    }
  }
}
