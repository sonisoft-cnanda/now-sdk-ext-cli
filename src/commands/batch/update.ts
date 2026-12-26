 

import { Flags } from '@oclif/core'
import { BatchOperations } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { formatBatchUpdateResult } from '../../services/batch-display.service.js'

export class Update extends AuthenticatedCommand<typeof Update> {

  static args = {
  }
static description = 'Reads a JSON file that holds an array of updates, or an object with an updates array. Each update is ' +
    '{"table": "...", "sysId": "...", "data": {...}} and is sent as one update, in file order. Records are named ' +
    'by sys_id; to change every record that matches a query, use nex bulk update.\n\n' +
    'By default a failed update is recorded and the rest continue, which is the opposite of nex batch create. ' +
    '--stop-on-error stops at the first failure and leaves the earlier updates in place. Either way the ' +
    'failures are listed in errors[] and, when there is one, the command exits 1 with the result still ' +
    'printed. There is no dry run.\n\n' +
    '--json returns {success, updatedCount, errors[], executionTimeMs}.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --file ./updates.json',
      description: 'Update records from a JSON file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --file ./updates.json --stop-on-error',
      description: 'Update records and stop on first error',
    },
  ]
static flags = {
    file: Flags.string({
      char: 'f',
      description: 'Path to a JSON file: an array of {table, sysId, data} updates, or {"updates": [...]}',
      required: true,
    }),
    'stop-on-error': Flags.boolean({
      default: false,
      description: 'Stop processing on first error. Off by default: later updates still run',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['update records', 'modify', 'by sys_id', 'json file', 'several tables'],
    output: '{success, updatedCount, errors[{updateIndex, table, sysId, error}], executionTimeMs}',
    seeAlso: ['batch create', 'bulk update'],
    useFor: [
      'applying different changes to several known records in one run',
      'updating records in several tables from one file',
    ],
    useInstead: [
      {command: 'bulk update', for: 'the same change to every record that matches a query; it has a dry run and this does not'},
      {command: 'batch create', for: 'creating records'},
      {command: 'metadata update', for: 'application files (script includes, business rules): it verifies scope and update set capture, which this does not'},
    ],
  }
static summary = 'Update records listed by sys_id, from a JSON file of {table, sysId, data} updates.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Update)
    let failed = false

    try {
      const fileContent = readFileSync(flags.file as string, 'utf-8')
      const data = JSON.parse(fileContent)

      const stopOnError = flags['stop-on-error']
      this.log(`Batch updating records from ${flags.file}...`)
      this.log(`Stop on error: ${stopOnError}`)

      const batchOps = new BatchOperations(this.instance)
      const result = await batchOps.batchUpdate({
        onProgress: (p: string) => this.log(p),
        stopOnError,
        updates: data.updates || data,
      })

      const lines = formatBatchUpdateResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      // An update in errors[] is a failure whatever success says.
      failed = !result.success || result.errors.length > 0
    } catch (error) {
      this._logger.error("Error occurred during batch update.", error as Error)
      this.error(error as Error)
    }

    // An update that failed is a failure of the command: it used to exit 0 with success: false in the output.
    if (failed) this.exit(1)
  }
}
