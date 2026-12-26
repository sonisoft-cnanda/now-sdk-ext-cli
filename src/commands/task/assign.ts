 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Assign extends AuthenticatedCommand<typeof Assign> {

  static args = {
  }
static description = 'Looks the task up by --number, then sets assigned_to to --user, assignment_group to --group, or both. Give at ' +
    'least one of the two. The lookup runs on the task table unless --table names another. It fails when no task ' +
    'has that number.\n\n' +
    '--user and --group are sent as given. A sys_id identifies the user or group exactly; a user_name, or a ' +
    'group\'s name, is matched by the instance. The record that comes back is checked: when a field that was ' +
    'asked for comes back empty, the instance did not find the user or group, and the command fails with exit ' +
    'code 1.\n\n' +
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
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --group "Service Desk"',
      description: 'Assign an incident to a group, leaving the user as it is',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --number CHG0010001 --table change_request --user admin',
      description: 'Assign a change request to a user',
    },
  ]
static flags = {
    'group': Flags.string({
      char: 'g',
      description: 'Group for assignment_group: its sys_id, or its exact name. Alone, or with --user',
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
      description: 'User for assigned_to: a sys_id, or a user_name. Alone, or with --group',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['assign', 'reassign', 'assigned to', 'assignment group', 'owner of a ticket', 'incident'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, ...}',
    seeAlso: ['task find', 'task comment', 'query'],
    useFor: [
      'assigning an incident or other task to a user',
      'setting the assignment group of a task, alone or with the user',
    ],
    useInstead: [
      {command: 'bulk update', for: 'assigning every task that matches a query'},
      {command: 'query', for: 'the sys_id of a user (sys_user) or of a group (sys_user_group)'},
    ],
  }
static summary = 'Assign a task, found by its number, to a user, to a group, or to both.'

  /** Neither a user nor a group is a usage error, said before a credential is looked for. */
  protected checkInput(): void {
    const {group, user} = this.flags as {group?: string; user?: string}
    if (!user?.trim() && !group?.trim()) {
      const {bin} = this.config
      throw usageError('Give --user, --group, or both: there is nothing to assign the task to.', [
        `${bin} task assign --number <number> --user <user_name or sys_id>`,
        `${bin} task assign --number <number> --group "<group name or sys_id>"`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Assign)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const table = flags.table as string
      const number = flags.number as string
      const {user} = flags
      const {group} = flags

      this.log(`Looking up task ${number} in table '${table}'...`)
      const record = await taskOps.findByNumber(table, number)

      if (!record || isNilOrEmpty(record.sys_id)) {
        this.error(`Task ${number} not found in table '${table}'.`)
        return
      }

      this.log(`Assigning ${number} to ${[user ? `user '${user}'` : '', group ? `group '${group}'` : ''].filter(Boolean).join(' and ')}...`)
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
