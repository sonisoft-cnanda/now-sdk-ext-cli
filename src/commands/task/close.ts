 
import { Flags } from '@oclif/core'
import { TaskOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { isNilOrEmpty } from '../../common/utils.js'
import { TaskDisplayService } from '../../services/task-display.service.js'

export class Close extends AuthenticatedCommand<typeof Close> {

  static args = {
  }
static description = 'Looks the incident up by --number, then sets state to 7 (Closed), close_notes to --notes and, when given, ' +
    'close_code to --close-code. Incidents only: the table is always incident. It fails when no incident has that ' +
    'number.\n\n' +
    'The state is read first: an incident that is already Closed (7) or Canceled (8) is refused and not ' +
    'changed, with exit code 1. An incident that was never resolved is closed directly if the instance accepts it. --close-code is checked against the instance\'s own list for incident.close_code before anything is written: a value or a label on the list is accepted, anything else is refused with the values named (nex metadata choice get incident close_code lists them). The values differ between releases. ' +
    'To set Resolved (6) and not Closed, use nex task resolve.\n\n' +
    '--json returns the updated record with stored values, not labels; text output shows its number, sys_id and ' +
    'state.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --number INC0010001 --notes "Issue confirmed resolved by user"',
      description: 'Close an incident with close notes',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -n INC0010001 --notes "Closed" --close-code "Known error"',
      description: 'Close with a specific close code',
    },
  ]
static flags = {
    'close-code': Flags.string({
      description: 'Value (or label) of a close code this instance offers; checked before anything is written',
      required: false,
    }),
    'notes': Flags.string({
      description: 'Close notes, written to close_notes',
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
    keywords: ['close', 'incident', 'closed', 'close notes', 'close code'],
    output: 'the updated record as the Table API returns it: {sys_id, number, state, ...}',
    seeAlso: ['task resolve', 'task comment', 'task find'],
    useFor: [
      'closing an incident with close notes',
      'setting the close code and the close notes of an incident in one step',
    ],
    useInstead: [
      {command: 'task resolve', for: 'the Resolved state (6), the step before Closed'},
      {command: 'task comment', for: 'adding a note without changing the state'},
      {command: 'bulk update', for: 'tasks that are not incidents, or many incidents at once'},
    ],
  }
static summary = 'Close an incident by number: set state Closed (7) with close notes.'

  /** Empty notes are a usage error, said before a credential is looked for or the incident is looked up. */
  protected checkInput(): void {
    if (!String(this.flags.notes ?? '').trim()) {
      throw usageError('--notes is empty. Close notes are required.', [`${this.config.bin} task close --number <number> --notes "<what was done>"`])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(Close)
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

      this.log(`Closing incident ${number}...`)
      const result = await taskOps.closeIncident({
        closeCode,
        closeNotes: notes,
        sysId: record.sys_id,
      })

      const lines = displayService.formatTaskResult(result, 'close', (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when closing incident.", error as Error)
      this.error(error as Error)
    }
  }
}
