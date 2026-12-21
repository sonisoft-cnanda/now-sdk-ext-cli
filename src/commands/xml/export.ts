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
    'Without --output, stdout is the XML document and nothing else, so it can be redirected to a file or piped; ' +
    'the progress line and a short summary (table, sys_id, unload date) go to stderr. With --output the XML is ' +
    'written to that file, replacing it if it exists, and the summary is printed on stdout.\n\n' +
    '--json returns {table, sysId, unloadDate, outputFile, xml}; outputFile is present only with --output.'
static examples = [
    {
      description: 'Export a record to stdout, redirected to a file',
      command: '<%= config.bin %> <%= command.id %> --table sys_script_include --sys-id abc123def456 > record.xml',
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
      description: 'File path to write the exported XML to, replacing an existing file. If omitted, the XML alone is printed to stdout.',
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
    const jsonOutput = flags.json ?? false

    try {
      const xmlManager = new XMLRecordManager(this.instance)

      // Progress goes to stderr: without --output, stdout is the XML document and has to parse as one. Both this
      // and this.log() are silent under --json.
      this.logToStderr(`Exporting record ${flags['sys-id']} from table '${flags.table}'...`)

      const result = await xmlManager.exportRecord({
        table: flags.table,
        sysId: flags['sys-id'],
      })

      if (flags.output) {
        const resolvedPath = path.resolve(flags.output)
        writeFileSync(resolvedPath, result.xml, 'utf-8')
        this.log(`XML written to ${resolvedPath}`)
      }

      const lines = displayService.formatExportResult(result, flags.output, jsonOutput)
      if (jsonOutput) {
        for (const line of lines) console.log(line)
      } else if (flags.output) {
        // The XML is in the file: the summary is the result.
        for (const line of lines) this.log(line)
      } else {
        // The XML is the result. The summary used to be printed ahead of it on stdout, with a blank line before
        // the XML declaration, and `> record.xml` wrote a file no XML parser would read.
        for (const line of lines) this.logToStderr(line)
        console.log(result.xml)
      }
    } catch (error) {
      this._logger.error("Error occurred during XML export.", error as Error)
      this.error(error as Error)
    }
  }
}
