 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Find extends AuthenticatedCommand<typeof Find> {

  static args = {
  }
static description = 'Returns the first record whose number equals --number, and fails when there is none. The lookup runs on the ' +
    'task table unless --table names another, so the default finds any type of task by its number. Name the ' +
    'specific table (incident, change_request) to get the columns of that table as well as those of task.\n\n' +
    '--json returns the whole record with stored values: state is a code such as "2", and a reference such as ' +
    'assigned_to holds a sys_id, not a name. For labels or chosen columns use nex query with --display-value and ' +
    '--fields.\n\n' +
    'Text output shows number, sys_id, short description, state, priority, assigned to, assignment group, opened ' +
    'at and class.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001',
      description: 'Find an incident by number',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n CHG0010001 --table change_request',
      description: 'Find a change request by number',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --table incident --json',
      description: 'Find an incident and output as JSON',
    },
  ]
static flags = {
    'number': Flags.string({
      char: 'n',
      description: 'Task number (e.g., INC0010001, CHG0010001)',
      required: true,
    }),
    'table': Flags.string({
      default: 'task',
      description: 'Table to look the number up in. The default, task, covers every type of task',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['incident', 'change request', 'ticket', 'INC', 'CHG', 'RITM', 'lookup by number'],
    output: 'the record as the Table API returns it: {sys_id, number, short_description, state, priority, assigned_to, ...}',
    seeAlso: ['query', 'task comment', 'task assign'],
    useFor: [
      'looking up one incident, change request or other task by its number',
      'getting the sys_id of a task from its number',
    ],
    useInstead: [
      {command: 'query', for: 'several tasks, a search by anything other than the number, or labels and chosen columns'},
      {command: 'aggregate count', for: 'how many tasks match a condition'},
      {command: 'attachment list', for: 'the files attached to the task (it takes the sys_id this returns)'},
    ],
  }
static summary = 'Find one task (incident, change request, any task) by its number and return the record.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Find)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const table = flags.table as string
      const number = flags.number as string

      this.log(`Looking up task ${number} in table '${table}'...`)
      const result = await taskOps.findByNumber(table, number)

      if (!result || isNilOrEmpty(result.sys_id)) {
        this.error(`Task ${number} not found in table '${table}'.`)
        return
      }

      const lines = displayService.formatFindResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when finding task.", error as Error)
      this.error(error as Error)
    }
  }
}
