 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Comment extends AuthenticatedCommand<typeof Comment> {

  static args = {
  }
static description = 'Looks the task up by --number, then writes --comment to its comments field, which the customer can see, or ' +
    'to work_notes with --work-note. The lookup runs on the task table unless --table names another, so the ' +
    'default works for any type of task. It fails when no task has that number.\n\n' +
    'Nothing else on the task is changed. --json returns the updated record with stored values, not labels; text ' +
    'output shows its number, sys_id, state and assignment.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --comment "Investigating the issue"',
      description: 'Add a comment to an incident',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n INC0010001 -c "Internal update" --work-note',
      description: 'Add a work note to an incident',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --number CHG0010001 --table change_request --comment "Approved"',
      description: 'Add a comment to a change request',
    },
  ]
static flags = {
    'comment': Flags.string({
      char: 'c',
      description: 'Comment text to add',
      required: true,
    }),
    'number': Flags.string({
      char: 'n',
      description: 'Task number (e.g., INC0010001)',
      required: true,
    }),
    'table': Flags.string({
      default: 'task',
      description: 'Table to look the number up in. The default, task, covers every type of task',
      required: false,
    }),
    'work-note': Flags.boolean({
      default: false,
      description: 'Add as work note (work_notes, internal) instead of comment (comments, customer-visible)',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['comment', 'work note', 'journal', 'add a note', 'update a ticket', 'incident'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, ...}',
    seeAlso: ['task find', 'task assign', 'task resolve'],
    useFor: [
      'adding a customer-visible comment to an incident or other task',
      'adding an internal work note to a task',
    ],
    useInstead: [
      {command: 'task resolve', for: 'resolving an incident with resolution notes; a comment does not change the state'},
      {command: 'task approve', for: 'approving a change request; it takes its own --comments'},
      {command: 'task find', for: 'reading the task; this command writes'},
    ],
  }
static summary = 'Add a comment or a work note to a task, found by its number.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Comment)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const table = flags.table as string
      const number = flags.number as string
      const comment = flags.comment as string
      const isWorkNote = flags['work-note']

      this.log(`Looking up task ${number} in table '${table}'...`)
      const record = await taskOps.findByNumber(table, number)

      if (!record || isNilOrEmpty(record.sys_id)) {
        this.error(`Task ${number} not found in table '${table}'.`)
        return
      }

      this.log(`Adding ${isWorkNote ? 'work note' : 'comment'} to ${number}...`)
      const result = await taskOps.addComment({
        comment,
        isWorkNote,
        recordSysId: record.sys_id,
        table,
      })

      const lines = displayService.formatTaskResult(result, 'comment', (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when adding comment to task.", error as Error)
      this.error(error as Error)
    }
  }
}
