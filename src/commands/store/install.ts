 

import { Flags } from '@oclif/core'
import { ApplicationManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { formatInstallResult } from '../../services/store-app-display.service.js'
import { StoreAppRepairDisplayService, trackerOf } from '../../services/store-app-repair-display.service.js'

export class Install extends AuthenticatedCommand<typeof Install> {

  static args = {
  }
  static description = 'Starts the install of one Store application through the Application Manager and waits for it, polling ' +
    'every --poll-interval (5000 ms by default) for up to --timeout (1800000 ms, 30 minutes). --app-id is the ' +
    'sys_id of the application in the Store listing and --version the version to install; nex store search ' +
    '--json returns both. --demo-data loads the demo data of the application as well.\n\n' +
    'The result has success, the final status and any error. A failed or timed-out install is reported there ' +
    'with success false, and the command exits 1, with the result still printed. --no-wait returns as soon ' +
    'as the install is started, with the tracker details the instance returned and no success field: the ' +
    'exit code then says only whether the install was started.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 --version 1.0.0',
      description: 'Install a store application and wait for completion',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 --version 1.0.0 --no-wait',
      description: 'Install without waiting for completion',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123 -v 1.0.0 --demo-data',
      description: 'Install with demo data',
    },
  ]
  static flags = {
    'app-id': Flags.string({
      description: 'sys_id of the Store application, as nex store search --json returns it',
      required: true,
    }),
    'demo-data': Flags.boolean({
      default: false,
      description: 'Load demo data during installation',
      required: false,
    }),
    'no-wait': Flags.boolean({
      default: false,
      description: 'Start the install and return its tracker details without waiting',
      required: false,
    }),
    'poll-interval': Flags.integer({
      default: 5000,
      description: 'Polling interval in milliseconds',
      required: false,
    }),
    timeout: Flags.integer({
      default: 1_800_000,
      description: 'How long to wait for the install, in milliseconds (the default is 30 minutes)',
      required: false,
    }),
    version: Flags.string({
      char: 'v',
      description: 'Application version to install',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['servicenow store', 'application manager', 'demo data', 'new application'],
    output: 'waited: {success, status, status_label, status_message, percent_complete, error}; --no-wait: {trackerId, status, message, links}',
    seeAlso: ['store search', 'store update', 'store repair'],
    useFor: [
      'installing an application from the ServiceNow Store',
      'installing a Store application together with its demo data',
    ],
    useInstead: [
      {command: 'store search', for: 'finding the sys_id and version of the application first'},
      {command: 'store update', for: 'moving an installed Store application to a newer version'},
      {command: 'store repair', for: 'reinstalling the version that is already installed, when it is broken'},
      {command: 'app repo-install', for: 'an application from your company repository, by scope'},
      {command: 'app install', for: 'several applications at once from a batch definition file'},
    ],
  }
static summary = 'Install a ServiceNow Store application by its sys_id and version, and wait for it.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Install)
    let failed = false

    try {
      const appId = flags['app-id'] as string
      const version = flags.version as string
      const demoData = flags['demo-data']
      const noWait = flags['no-wait']
      const pollInterval = flags['poll-interval'] as number
      const timeout = flags.timeout as number

      this.log(`Installing store application ${appId} (version: ${version})...`)

      const appMgr = new ApplicationManager(this.instance)

      let result: any

      const jsonOutput = flags.json ?? false

      if (noWait) {
        result = await appMgr.installStoreApplication({
          appId,
          loadDemoData: demoData,
          version,
        })
        this.log('Installation started; it runs on the instance.')
      } else {
        this.log(`Waiting for installation to complete (poll: ${pollInterval}ms, timeout: ${timeout}ms)...`)
        result = await appMgr.installStoreApplicationAndWait(
          { appId, loadDemoData: demoData, version },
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

      // Only a waited install has an outcome: StoreAppFinalResult.success is false when it failed or timed out.
      failed = !noWait && !result?.success
    } catch (error) {
      this._logger.error("Error occurred when installing store application.", error as Error)
      this.error(error as Error)
    }

    // A failed or timed-out install is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1)
  }
}
