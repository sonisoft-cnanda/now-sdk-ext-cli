import {Args, Errors, Flags} from '@oclif/core'
import {
  ApplicationManager,
  flushLogs,
  isPolicyRefusal,
  StoreAppRepairError,
  type StoreAppRepairResult,
  type StoreAppRepairStart,
} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {projectStoreAppRepairError, repairOutcome, StoreAppRepairDisplayService} from '../../services/store-app-repair-display.service.js'

/** What kind of failure ended the wait, without any of its response body. */
function waitFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  const status = /\bstatus:? (\d{3})\b/i.exec(message)?.[1]
  if (status) return `HTTP ${status}`
  const name = error instanceof Error ? error.name : ''
  return /^[A-Z]\w{0,40}$/.test(name) && name !== 'Error' ? name : 'see the log'
}

export default class StoreRepair extends AuthenticatedCommand<typeof StoreRepair> {
  static args = {
    app: Args.string({description: 'The installed application: its scope (e.g. x_acme_app) or its sys_store_app sys_id.', required: true}),
  }
  static description = `Reinstalls the installed version from the application repository, without uninstalling the application. This is the Repair Application link on the application's sys_store_app record. Use it when an installed application is broken, or an install or update skipped files it should have applied. It waits for the repair (polling every --poll-interval, for up to --timeout: 30 minutes by default) and reports the upgrade history it wrote, including the files it did not apply (at most 50 are listed).

Repaired is reported only when the App Client succeeded AND wrote a new, finished upgrade history row: it also reports success when it decided no reinstall was necessary. A repair that is not confirmed exits 1. Refused before anything is sent for an inactive application, one that contains plugins, and one developed on this instance. A repair is a write, so --read-only and --deny-write refuse it.`
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> x_acme_app', description: 'Repair an installed application by scope and wait for it'},
    {command: '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --json', description: 'By sys_store_app sys_id, as JSON'},
    {command: '<%= config.bin %> <%= command.id %> x_acme_app --no-wait', description: 'Start it and return the tracker id'},
  ]
  static flags = {
    'demo-data': Flags.boolean({default: false, description: 'Also load the application\'s demo data. Refused for an application that has none.'}),
    'no-wait': Flags.boolean({default: false, description: 'Start the repair and return its tracker id without waiting.'}),
    'poll-interval': Flags.integer({default: 5000, description: 'Polling interval in milliseconds.', min: 1000}),
    timeout: Flags.integer({
      default: 1_800_000,
      description: 'How long to wait, in milliseconds. A queued repair can wait minutes before it runs.',
      min: 1000,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['reinstall', 'broken application', 'skipped files', 'upgrade history', 'app client'],
    output: 'waited: {repaired, success, status, status_label, percent_complete, app{sysId, name, scope, version}, trackerId, endpoint, history{counts, skippedFiles[]}, warnings[]}; --no-wait: {app, trackerId, endpoint, operation}',
    seeAlso: ['store update', 'store install', 'query app'],
    useFor: [
      'an installed application that is broken or missing files',
      'reapplying the files an install or update skipped',
    ],
    useInstead: [
      {command: 'store update', for: 'moving the application to a newer version (repair reinstalls the installed one)'},
      {command: 'store install', for: 'an application that is not installed'},
      {command: 'app uninstall', for: 'removing the application'},
    ],
  }
  static summary = 'Repair an installed store or company application by reinstalling its installed version.'

  protected async catch(error: Error & {exitCode?: number}): Promise<void> {
    if (!(error instanceof StoreAppRepairError)) return super.catch(error)
    const failure = projectStoreAppRepairError(error)
    await flushLogs()
    const message = this.jsonEnabled() ? failure.message : new StoreAppRepairDisplayService().failure(failure).join('\n')
    const safe = new Errors.CLIError(message, {code: failure.code, exit: 1, suggestions: failure.remediation})
    Object.assign(safe, {storeAppRepair: failure})
    return super.catch(safe)
  }

  public async run(): Promise<StoreAppRepairResult | StoreAppRepairStart> {
    const manager = new ApplicationManager(this.instance)
    const display = new StoreAppRepairDisplayService()
    const text = !this.jsonEnabled()

    const started = await manager.repairStoreApplication({app: this.args.app, loadDemoData: this.flags['demo-data']})
    if (text) for (const line of display.started(started)) this.log(line)
    const auth = {auth: this.flags.auth, credStore: this.flags['cred-store']}
    if (this.flags['no-wait']) {
      if (text) this.log(display.follow(started.trackerId, auth))
      return started
    }

    let result: StoreAppRepairResult
    try {
      result = await manager.waitForStoreApplicationRepair(started, this.flags['poll-interval'], this.flags.timeout, progress => {
        if (text) this.log(display.progress(progress))
      })
    } catch (error) {
      if (isPolicyRefusal(error)) throw error
      // The repair is on the instance by now: say so, with its tracker, so nobody starts a second one.
      // The full error goes to the log; the message names only its kind, never a response body.
      this._logger.error('Waiting for the store application repair failed.', error as Error)
      const failure = new Errors.CLIError(
        `The repair started (tracker ${display.clean(started.trackerId)}) but waiting for it failed (${waitFailure(error)}), so it may still be running. ${display.follow(started.trackerId, auth)}`,
        {code: 'wait_failed', exit: 1},
      )
      Object.assign(failure, {storeAppRepair: started})
      throw failure
    }

    if (text) for (const line of display.result(result)) this.log(line)
    if (!result.repaired) {
      const code = repairOutcome(result)
      const failure = new Errors.CLIError(text ? display.outcome(result, auth) : `Store application repair ${code}.`, {code, exit: 1})
      Object.assign(failure, {storeAppRepair: result})
      throw failure
    }

    return result
  }
}
