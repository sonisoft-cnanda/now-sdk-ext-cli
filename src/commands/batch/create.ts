 

import { Flags } from '@oclif/core'
import { BatchOperations } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { formatBatchCreateResult } from '../../services/batch-display.service.js'

export class Create extends AuthenticatedCommand<typeof Create> {

  static args = {
  }
static description = 'Reads a JSON file that holds an array of operations, or an object with an operations array. Each operation ' +
    'is {"table": "...", "data": {...}} and is sent as one insert, in file order. Give an operation "saveAs": "key" ' +
    // The placeholder is literal: it is what the file contains.
    // eslint-disable-next-line no-template-curly-in-string
    'and later operations can write ${key} in their data to stand for the sys_id it created: that is how a parent ' +
    'and its children are created from one file.\n\n' +
    'This writes as the authenticated account, not as a user named in the data. Only run with explicit authorization. ' +
    'For a user’s create decision without inserting, use nex access check USER TABLE --operation create.\n\n' +
    'By default the run stops at the first failure (--transaction). This is not a database transaction: records ' +
    'created before the failure stay. --no-transaction carries on past failures. Either way the failures are ' +
    'listed in errors[] and, when there is one, the command exits 1 with the result still printed.\n\n' +
    '--json returns {success, createdCount, sysIds, errors[], executionTimeMs}. sysIds holds only the operations ' +
    'that have saveAs; other created records are counted and their sys_ids are not reported.'
static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --file ./records.json',
      description: 'Create records from a JSON file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --file ./records.json --no-transaction',
      description: 'Create records without transactional mode',
    },
  ]
static flags = {
    file: Flags.string({
      char: 'f',
      description: 'Path to a JSON file: an array of {table, data, saveAs} operations, or {"operations": [...]}',
      required: true,
    }),
    transaction: Flags.boolean({
      allowNo: true,
      default: true,
      description: 'Stop on first error (transactional). On by default; --no-transaction continues past errors.',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['insert', 'create records', 'bulk create', 'json file', 'seed data', 'parent and child records'],
    output: '{success, createdCount, sysIds{saveAs: sys_id}, errors[{operationIndex, table, error}], executionTimeMs}',
    seeAlso: ['batch update', 'bulk update', 'xml import'],
    useFor: [
      'creating several records in one run from a file',
      'creating a parent record and the children that refer to it',
      'loading test data',
    ],
    useInstead: [
      {command: 'batch update', for: 'changing existing records, listed by sys_id'},
      {command: 'bulk update', for: 'changing every record that matches a query'},
      {command: 'metadata insert', for: 'application files (script includes, business rules): it verifies scope and update set capture, which this does not'},
      {command: 'xml import', for: 'records exported as XML'},
    ],
  }
static summary = 'Create records, in order, from a JSON file of {table, data} operations.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Create)
    let failed = false

    try {
      const fileContent = readFileSync(flags.file as string, 'utf-8')
      const data = JSON.parse(fileContent)

      const {transaction} = flags
      this.log(`Batch creating records from ${flags.file}...`)
      this.log(`Transactional mode: ${transaction}`)

      const batchOps = new BatchOperations(this.instance)
      const result = await batchOps.batchCreate({
        onProgress: (p: string) => this.log(p),
        operations: data.operations || data,
        transaction,
      })

      const lines = formatBatchCreateResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      // An operation in errors[] is a failure whatever success says.
      failed = !result.success || result.errors.length > 0
    } catch (error) {
      this._logger.error("Error occurred during batch create.", error as Error)
      this.error(error as Error)
    }

    // An operation that failed is a failure of the command: it used to exit 0 with success: false in the output.
    if (failed) this.exit(1)
  }
}
