/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { XMLRecordManager } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { XmlDisplayService } from '../../services/xml-display.service.js'

export class XmlImport extends AuthenticatedCommand<typeof XmlImport> {

  static args = {}
static description = 'Uploads the file to the XML upload processor of the instance (sys_upload.do), with --table as the target ' +
    'table. The file must be in ServiceNow unload format, as nex xml export writes it.\n\n' +
    'Success means only that the instance answered HTTP 200. nex does not check which records were created or ' +
    'changed, and there is no dry run: confirm the result with nex query.\n\n' +
    'Text output prints the response body of the instance as it came back. --json returns {success, targetTable, ' +
    'responseBody}.'
static examples = [
    {
      description: 'Import records from an XML file',
      command: '<%= config.bin %> <%= command.id %> --file ./export.xml --table sys_script_include',
    },
    {
      description: 'Import with JSON output',
      command: '<%= config.bin %> <%= command.id %> --file ./records.xml --table incident --json',
    },
  ]
static flags = {
    'file': Flags.string({
      char: 'f',
      description: 'Path to the XML file to import (ServiceNow unload format)',
      required: true,
    }),
    'table': Flags.string({
      char: 't',
      description: 'Target table to import records into',
      required: true,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['import xml', 'unload', 'upload xml', 'restore a record', 'move a record'],
    output: '{success, targetTable, responseBody}',
    seeAlso: ['xml export', 'query', 'batch create'],
    useFor: [
      'loading a record exported with nex xml export into an instance',
      'restoring a record from an XML copy',
    ],
    useInstead: [
      {command: 'batch create', for: 'new records described as JSON field values, not unload XML'},
      {command: 'metadata insert', for: 'a new application file (script include, business rule); it verifies the scope and the update set capture'},
      {command: 'attachment upload', for: 'attaching a file to a record without importing its contents'},
    ],
  }
static summary = 'Import the records in a ServiceNow unload XML file into a table.'

  async run(): Promise<void> {
    const { flags } = await this.parse(XmlImport)
    const displayService = new XmlDisplayService()

    try {
      const xmlManager = new XMLRecordManager(this.instance)

      const resolvedPath = path.resolve(flags.file)
      this.log(`Reading XML file: ${resolvedPath}`)
      const xmlContent = readFileSync(resolvedPath, 'utf-8')

      this.log(`Importing records into table '${flags.table}'...`)

      const result = await xmlManager.importRecords({
        xmlContent,
        targetTable: flags.table,
      })

      const lines = displayService.formatImportResult(result, flags.json ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred during XML import.", error as Error)
      this.error(error as Error)
    }
  }
}
