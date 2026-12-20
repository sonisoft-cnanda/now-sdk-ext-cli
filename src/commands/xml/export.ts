/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { XMLRecordManager } from '@sonisoft/now-sdk-ext-core'
import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { XmlDisplayService } from '../../services/xml-display.service.js'

export class XmlExport extends AuthenticatedCommand<typeof XmlExport> {

  static args = {}
static description = 'Fetches the unload XML of one record, named by --table and --sys-id: the format that nex xml import reads. ' +
    'One record per run.\n\n' +
    'With --output the XML is written to that file, replacing it if it exists, and a short summary is printed. ' +
    'Without --output the XML is printed after a progress line and the summary, so stdout is not a clean XML ' +
    'document: use --output for a file, or --json and read its xml field.\n\n' +
    '--json returns {table, sysId, unloadDate, outputFile, xml}; outputFile is present only with --output.'
static examples = [
    {
      description: 'Export a record to stdout',
      command: '<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id abc123def456',
    },
    {
      description: 'Export and save to a file',
      command: '<%= config.bin %> <%= command.id %> --table incident --sys-id abc123 --output ./export.xml',
    },
    {
      description: 'Export as JSON metadata',
      command: '<%= config.bin %> <%= command.id %> --table sys_script --sys-id abc123 --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name of the record to export',
      required: true,
    }),
    'sys-id': Flags.string({
      char: 's',
      description: 'Sys ID of the record to export',
      required: true,
    }),
    'output': Flags.string({
      char: 'o',
      description: 'File path to write the exported XML to, replacing an existing file. If omitted, XML is printed to stdout.',
      required: false,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['unload', 'export xml', 'backup a record', 'copy a record', 'move a record'],
    output: '{table, sysId, unloadDate, outputFile, xml}',
    seeAlso: ['xml import', 'update-set export', 'query'],
    useFor: [
      'saving one record as XML, to load it into another instance',
      'keeping a copy of a record before changing it',
    ],
    useInstead: [
      {command: 'update-set export', for: 'a whole update set, not one record'},
      {command: 'query', for: 'the field values of records as JSON; XML is for moving a record, not for reading it'},
    ],
  }
static summary = 'Export one record as ServiceNow unload XML, to stdout or to a file.'

  async run(): Promise<void> {
    const { flags } = await this.parse(XmlExport)
    const displayService = new XmlDisplayService()

    try {
      const xmlManager = new XMLRecordManager(this.instance)

      this.log(`Exporting record ${flags['sys-id']} from table '${flags.table}'...`)

      const result = await xmlManager.exportRecord({
        table: flags.table,
        sysId: flags['sys-id'],
      })

      if (flags.output) {
        const resolvedPath = path.resolve(flags.output)
        writeFileSync(resolvedPath, result.xml, 'utf-8')
        this.log(`XML written to ${resolvedPath}`)
      }

      const lines = displayService.formatExportResult(result, flags.output, flags.json ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      // If no output file and not JSON mode, print the raw XML to stdout
      if (!flags.output && !(flags.json ?? false)) {
        this.log('')
        console.log(result.xml)
      }
    } catch (error) {
      this._logger.error("Error occurred during XML export.", error as Error)
      this.error(error as Error)
    }
  }
}
