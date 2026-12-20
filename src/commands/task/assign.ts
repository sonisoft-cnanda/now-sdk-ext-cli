 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Assign extends AuthenticatedCommand<typeof Assign> {

  static args = {
  }
static description = 'Looks the task up by --number, then sets assigned_to to --user and, when --group is given, assignment_group ' +
    'to it. --user is required, so a group alone cannot be set here. The lookup runs on the task table unless ' +
    '--table names another. It fails when no task has that number.\n\n' +
    '--user and --group are sent as given: nex does not look them up. A sys_id identifies the user or group ' +
    'exactly; whether a name is accepted is decided by the instance, so check assigned_to in the result.\n\n' +
    '--json returns the updated record with stored values, not labels; text output shows its number, sys_id, state ' +
    'and assignment.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --user admin',
      description: 'Assign an incident to a user',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n INC0010001 -u admin -g "Service Desk"',
      description: 'Assign an incident to a user and group',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --number CHG0010001 --table change_request --user admin',
      description: 'Assign a change request to a user',
    },
  ]
static flags = {
    'group': Flags.string({
      char: 'g',
      description: 'Value for assignment_group, sent as given; the sys_id of the group is exact',
      required: false,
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
    'user': Flags.string({
      char: 'u',
      description: 'Value for assigned_to, sent as given; the sys_id of the user is exact',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['assign', 'reassign', 'assigned to', 'assignment group', 'owner of a ticket', 'incident'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, ...}',
    seeAlso: ['task find', 'task comment', 'query'],
    useFor: [
      'assigning an incident or other task to a user',
      'setting the user and the assignment group of a task together',
    ],
    useInstead: [
      {command: 'bulk update', for: 'assigning every task that matches a query, or setting only the group'},
      {command: 'query', for: 'the sys_id of a user (sys_user) or of a group (sys_user_group)'},
    ],
  }
static summary = 'Assign a task, found by its number, to a user and optionally to a group.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Assign)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const table = flags.table as string
      const number = flags.number as string
      const user = flags.user as string
      const {group} = flags

      this.log(`Looking up task ${number} in table '${table}'...`)
      const record = await taskOps.findByNumber(table, number)

      if (!record || isNilOrEmpty(record.sys_id)) {
        this.error(`Task ${number} not found in table '${table}'.`)
        return
      }

      this.log(`Assigning ${number} to user '${user}'${group ? ` in group '${group}'` : ''}...`)
      const result = await taskOps.assignTask({
        assignedTo: user,
        assignmentGroup: group,
        recordSysId: record.sys_id,
        table,
      })

      const lines = displayService.formatTaskResult(result, 'assign', (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when assigning task.", error as Error)
      this.error(error as Error)
    }
  }
}
