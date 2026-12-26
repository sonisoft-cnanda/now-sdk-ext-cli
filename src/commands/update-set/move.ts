 
import { Flags } from '@oclif/core'
import { UpdateSetManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { UpdateSetDisplayService } from '../../services/update-set-display.service.js'

export class Move extends AuthenticatedCommand<typeof Move> {

  static args = {
  }
  static description = 'Moves captures (sys_update_xml records) into the --target set: every capture of --source, at most 1000, ' +
    'or the captures listed in --records. One of the two is required; when both are given --records is used ' +
    'and --source is ignored. Each capture is moved by its own request and read back, and the result counts ' +
    'those moved and those that failed.\n\n' +
    'Nothing is checked before the move: the state and application of the target and the captures it already ' +
    'holds are not examined, and no reason is recorded. A capture the platform refuses to move, such as one ' +
    'of another application, is counted as failed and listed with the reason. When any capture failed the ' +
    'command exits 1, with the result still printed; the captures that did move stay moved. For one capture ' +
    'with those checks, use nex update-set move-capture.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --target us-002 --source us-001',
      description: 'Move all records from one update set to another',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --target us-002 --records "rec-001,rec-002,rec-003"',
      description: 'Move specific records to a target update set',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --target us-002 --source us-001 --json',
      description: 'Move records with JSON output',
    },
  ]
  static flags = {
    'records': Flags.string({
      description: 'Comma-separated sys_ids of the captures (sys_update_xml records) to move. Used instead of --source when both are given.',
      required: false,
    }),
    'source': Flags.string({
      description: 'sys_id of the update set to move every capture from (at most 1000)',
      required: false,
    }),
    'target': Flags.string({
      description: 'sys_id of the update set to move the captures into',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['merge update sets', 'transfer captures', 'sys_update_xml', 'bulk move'],
    output: '{moved, failed, records[{sys_id, name, type, status}], errors[{sys_id, error}]}',
    seeAlso: ['update-set move-capture', 'update-set inspect', 'update-set clone'],
    useFor: [
      'moving all the captures of one update set into another',
      'moving several captures at once by their sys_ids',
    ],
    useInstead: [
      {command: 'update-set move-capture', for: 'one capture, checked first (same application, target In progress and not a Default, no duplicate or newer capture) with the reason recorded'},
      {command: 'update-set clone', for: 'copying captures and leaving the originals where they are'},
    ],
  }
static summary = "Move captured changes to another update set: a whole set's, or a list of them."

  async run(): Promise<void> {
    const { flags } = await this.parse(Move)
    const displayService = new UpdateSetDisplayService()
    let failed = false

    try {
      const updateSetMgr = new UpdateSetManager(this.instance)

      this.log(`Moving records to update set: ${flags.target}`)
      const result = await updateSetMgr.moveRecordsToUpdateSet(flags.target, {
        recordSysIds: flags.records?.split(',')?.map(r => r.trim()),
        sourceUpdateSet: flags.source,
      })

      const lines = displayService.formatMoveResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      // MoveRecordsResult has no success flag: a capture that did not move is in failed and in errors[].
      failed = result.failed > 0 || result.errors.length > 0
    } catch (error) {
      this._logger.error("Error occurred when moving records between update sets.", error as Error)
      this.error(error as Error)
    }

    // A capture that did not move is a failure of the command: it used to exit 0 with failed above zero.
    if (failed) this.exit(1)
  }
}
