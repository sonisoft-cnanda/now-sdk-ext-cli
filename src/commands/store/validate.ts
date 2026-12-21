 

import { Flags } from '@oclif/core'
import { ApplicationManager } from '@sonisoft/now-sdk-ext-core'
import { readFileSync } from 'node:fs'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { formatValidationResult } from '../../services/store-app-display.service.js'

export class Validate extends AuthenticatedCommand<typeof Validate> {

  static args = {
  }
  static description = 'Reads the batch definition file that nex app install takes and, for each package in it, asks the ' +
    'Application Manager of the instance whether that application is installed and at which version. Nothing ' +
    'is installed or changed. Each application is reported as valid (installed at the requested version), ' +
    'update_needed (the installed version is older), mismatch (the installed version is newer), ' +
    'not_installed, or error, with totals.\n\n' +
    'The text output gives whether the batch is valid, the totals, and for each application its status, the ' +
    'requested version and the installed version; --json returns the same as one document. Valid means no ' +
    'application reported an error: an application that still has to be installed or upgraded does not ' +
    'make the batch invalid. A batch that is not valid exits 1, with the result still printed. The structure ' +
    'of the file is not checked beyond being JSON with a packages array, whose entries need id (the ' +
    'application sys_id) and requested_version.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --file ./batch-definition.json',
      description: 'Validate a batch definition file',
    },
  ]
  static flags = {
    file: Flags.string({
      char: 'f',
      description: 'Path to the batch definition JSON file, the one nex app install takes',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['batch definition', 'installed versions', 'compare versions', 'preflight', 'packages'],
    output: '{isValid, totalApplications, alreadyValid, needsInstallation, needsUpgrade, errors, applications[{id, name, requested_version, installed_version, isInstalled, isVersionMatch, isUpdateAvailable, needsAction, validationStatus, error}]}',
    seeAlso: ['app install', 'store search'],
    useFor: [
      'checking a batch definition file before nex app install',
      'which applications in a list are missing or behind on an instance',
    ],
    useInstead: [
      {command: 'app install', for: 'installing the applications in the file (validate installs nothing)'},
      {command: 'store search', for: 'listing installed Store applications or available updates without a file'},
    ],
  }
static summary = 'Check a batch definition file against the instance: what is installed, what is not.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Validate)
    let failed = false

    try {
      const filePath = flags.file as string

      this.log(`Validating batch definition file: ${filePath}...`)

      // Read and parse file to ensure it is valid JSON
      const fileContent = readFileSync(filePath, 'utf-8')
      JSON.parse(fileContent)

      const appMgr = new ApplicationManager(this.instance)
      const result = await appMgr.validateBatchDefinition(filePath)

      const lines = formatValidationResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }

      // errors is the number of applications that could not be checked; isValid is false when it is above zero.
      failed = !result?.isValid || (result.errors ?? 0) > 0
    } catch (error) {
      this._logger.error("Error occurred when validating batch definition.", error as Error)
      this.error(error as Error)
    }

    // A batch that is not valid is a failure of the command: it used to exit 0 with isValid: false in the output.
    if (failed) this.exit(1)
  }
}
