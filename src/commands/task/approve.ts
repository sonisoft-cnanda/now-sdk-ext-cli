 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Approve extends AuthenticatedCommand<typeof Approve> {

  static args = {
  }
static description = 'Looks the change request up by --number, then sets its approval field to approved and, when --comments is ' +
    'given, adds that text as a comment. Change requests only: the table is always change_request. It fails when ' +
    'no change request has that number.\n\n' +
    'This writes the approval field of the change itself. It does not touch the approval records of the ' +
    'individual approvers (sysapproval_approver), and it does not check the current state or approval first.\n\n' +
    '--json returns the updated record with stored values, not labels; text output shows its number, sys_id, state ' +
    'and approval.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number CHG0010001',
      description: 'Approve a change request',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n CHG0010001 -c "Looks good, approved"',
      description: 'Approve a change request with comments',
    },
  ]
static flags = {
    'comments': Flags.string({
      char: 'c',
      description: 'Text added to the comments of the change request',
      required: false,
    }),
    'number': Flags.string({
      char: 'n',
      description: 'Change request number (e.g., CHG0010001)',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['approve', 'approval', 'change request', 'CHG', 'sign off'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, approval, ...}',
    seeAlso: ['task find', 'task comment', 'query'],
    useFor: [
      'marking a change request approved',
      'approving a change request with a comment',
    ],
    useInstead: [
      {command: 'query', for: 'who the approvers are and what each decided (sysapproval_approver)'},
      {command: 'bulk update', for: 'rejecting a change request, or an approval on any other table'},
      {command: 'task comment', for: 'commenting without approving'},
    ],
  }
static summary = 'Approve a change request by number: set its approval field to approved.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Approve)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const number = flags.number as string
      const {comments} = flags

      this.log(`Looking up change request ${number}...`)
      const record = await taskOps.findByNumber('change_request', number)

      if (!record || isNilOrEmpty(record.sys_id)) {
        this.error(`Change request ${number} not found.`)
        return
      }

      this.log(`Approving change request ${number}...`)
      const result = await taskOps.approveChange({
        comments,
        sysId: record.sys_id,
      })

      const lines = displayService.formatTaskResult(result, 'approve', (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when approving change request.", error as Error)
      this.error(error as Error)
    }
  }
}
