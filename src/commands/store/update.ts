 

import { Flags } from '@oclif/core'
import { ApplicationManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { formatInstallResult } from '../../services/store-app-display.service.js'
import { StoreAppRepairDisplayService, trackerOf } from '../../services/store-app-repair-display.service.js'

export class Update extends AuthenticatedCommand<typeof Update> {

  static args = {
  }
  static description = 'Starts the update of one installed Store application through the Application Manager and waits for it, ' +
    'polling every --poll-interval (5000 ms by default) for up to --timeout (1800000 ms, 30 minutes). ' +
    '--app-id is the sys_id of the application and --version the version to move to; nex store search --tab ' +
    'updates --json lists the applications that have one. There is no flag for demo data here.\n\n' +
    'The result has success, the final status and any error. A failed or timed-out update is reported there ' +
    'with success false, and the command exits 1, with the result still printed. --no-wait returns as soon ' +
    'as the update is started, with the tracker details the instance returned and no success field: the ' +
    'exit code then says only whether the update was started.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 --version 2.0.0',
      description: 'Update a store application and wait for completion',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 --version 2.0.0 --no-wait',
      description: 'Update without waiting for completion',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 -v 2.0.0 --timeout 3600000',
      description: 'Update with custom timeout (1 hour)',
    },
  ]
  static flags = {
    'app-id': Flags.string({
      description: 'sys_id of the installed Store application, as nex store search --json returns it',
      required: true,
    }),
    'no-wait': Flags.boolean({
      default: false,
      description: 'Start the update and return its tracker details without waiting',
      required: false,
    }),
    'poll-interval': Flags.integer({
      default: 5000,
      description: 'Polling interval in milliseconds',
      required: false,
    }),
    timeout: Flags.integer({
      default: 1_800_000,
      description: 'How long to wait for the update, in milliseconds (the default is 30 minutes)',
      required: false,
    }),
    version: Flags.string({
      char: 'v',
      description: 'Target application version',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['upgrade application', 'servicenow store', 'new version', 'application manager'],
    output: 'waited: {success, status, status_label, status_message, percent_complete, error}; --no-wait: {trackerId, status, message, links}',
    seeAlso: ['store search', 'store install', 'store repair'],
    useFor: [
      'moving an installed Store application to a newer version',
      'applying the updates that nex store search --tab updates lists',
    ],
    useInstead: [
      {command: 'store install', for: 'an application that is not installed yet'},
      {command: 'store repair', for: 'reinstalling the same version, when the installed application is broken'},
      {command: 'app repo-install', for: 'upgrading an application from your company repository (pass --version)'},
      {command: 'app install', for: 'installing or upgrading several applications from a batch definition file'},
    ],
  }
static summary = 'Update an installed ServiceNow Store application to a given version, and wait for it.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Update)
    let failed = false

    try {
      const appId = flags['app-id'] as string
      const version = flags.version as string
      const noWait = flags['no-wait']
      const pollInterval = flags['poll-interval'] as number
      const timeout = flags.timeout as number

      this.log(`Updating store application ${appId} to version ${version}...`)

      const appMgr = new ApplicationManager(this.instance)

      let result: any

      const jsonOutput = flags.json ?? false

      if (noWait) {
        result = await appMgr.updateStoreApplication({
          appId,
          version,
        })
        this.log('Update started; it runs on the instance.')
      } else {
        this.log(`Waiting for update to complete (poll: ${pollInterval}ms, timeout: ${timeout}ms)...`)
        result = await appMgr.updateStoreApplicationAndWait(
          { appId, version },
          pollInterval,
          timeout,
        )
      }

      const lines = formatInstallResult(result, jsonOutput)
      for (const line of lines) {
        jsonOutput ? console.log(line) : this.log(line)
      }

      // A started run is followed through its execution tracker; the command to read it, with the id filled in.
      // Text mode only: under --json the tracker id is in the document. Nothing when the result has no usable id.
      const tracker = noWait ? trackerOf(result) : undefined
      if (tracker && !jsonOutput) this.log(new StoreAppRepairDisplayService().follow(tracker, {auth: flags.auth, credStore: flags['cred-store']}))

      // Only a waited update has an outcome: StoreAppFinalResult.success is false when it failed or timed out.
      failed = !noWait && !result?.success
    } catch (error) {
      this._logger.error("Error occurred when updating store application.", error as Error)
      this.error(error as Error)
    }

    // A failed or timed-out update is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1)
  }
}
