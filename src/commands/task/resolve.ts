 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Resolve extends AuthenticatedCommand<typeof Resolve> {

  static args = {
  }
static description = 'Looks the incident up by --number, then sets state to 6 (Resolved), close_notes to --notes and, when given, ' +
    'close_code to --close-code. Incidents only: the table is always incident. It fails when no incident has that ' +
    'number.\n\n' +
    'The current state is not checked first, and whether the change is accepted is decided by the rules of the ' +
    'instance. If the instance requires a close code, pass --close-code with one of its choice values. To set the ' +
    'final Closed state, use nex task close.\n\n' +
    '--json returns the updated record with stored values, not labels; text output shows its number, sys_id and ' +
    'state.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --notes "Issue resolved by restarting the service"',
      description: 'Resolve an incident with resolution notes',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n INC0010001 --notes "Fixed" --close-code "Solved (Permanently)"',
      description: 'Resolve with a specific close code',
    },
  ]
static flags = {
    'close-code': Flags.string({
      description: 'Value for close_code, sent as given',
      required: false,
    }),
    'notes': Flags.string({
      description: 'Resolution notes, written to close_notes',
      required: true,
    }),
    'number': Flags.string({
      char: 'n',
      description: 'Incident number (e.g., INC0010001)',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['resolve', 'incident', 'resolution notes', 'close code', 'mark as fixed'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, ...}',
    seeAlso: ['task close', 'task comment', 'task find'],
    useFor: [
      'marking an incident Resolved with resolution notes',
      'setting the close code and the resolution notes of an incident in one step',
    ],
    useInstead: [
      {command: 'task close', for: 'the final Closed state (7); this sets Resolved (6)'},
      {command: 'task comment', for: 'adding a note without changing the state'},
      {command: 'bulk update', for: 'tasks that are not incidents, or many incidents at once'},
    ],
  }
static summary = 'Resolve an incident by number: set state Resolved (6) with resolution notes.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Resolve)
    const displayService = new TaskDisplayService()

    try {
      const taskOps = new TaskOperations(this.instance)
      const number = flags.number as string
      const notes = flags.notes as string
      const closeCode = flags['close-code']

      this.log(`Looking up incident ${number}...`)
      const record = await taskOps.findByNumber('incident', number)

      if (!record || isNilOrEmpty(record.sys_id)) {
        this.error(`Incident ${number} not found.`)
        return
      }

      this.log(`Resolving incident ${number}...`)
      const result = await taskOps.resolveIncident({
        closeCode,
        resolutionNotes: notes,
        sysId: record.sys_id,
      })

      const lines = displayService.formatTaskResult(result, 'resolve', (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when resolving incident.", error as Error)
      this.error(error as Error)
    }
  }
}
