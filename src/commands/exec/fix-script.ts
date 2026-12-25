import {Args, Errors, Flags} from '@oclif/core'
import {type FixScriptPlan, FixScriptRunner, type FixScriptRunResult} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {cancelOnInterrupt, finishedAnyway, isScriptStopped, stoppedError, timeoutFlag} from '../../common/script-run.js'
import {isScriptScopeError, scriptScopeSuggestions} from '../../common/script-scope-error.js'

export default class ExecFixScript extends AuthenticatedCommand<typeof ExecFixScript> {
  static args = {
    script: Args.string({description: 'sys_id or exact name of the fix script (sys_script_fix).', required: true}),
  }
  static description = 'Without --yes nothing runs: the command shows the script, the scope it would run in and whether its ' +
    '"Record for rollback" setting is on.\n\n' +
    'With --yes the stored script is sent unchanged through Scripts - Background, in the scope of its record. ' +
    'This is not the Run Fix Script action of the platform: no fix script log is written, and the run shows ' +
    'only in the script execution history. Customizations it makes are captured in your current update set.\n\n' +
    'Undo: when "Record for rollback" is on, the execution id and the nex exec rollback command that undoes ' +
    'the run go to stderr. When it is off, the run cannot be rolled back.\n\n' +
    'Ctrl-C and --timeout cancel the script on the instance; what it wrote before that stays. The exit code ' +
    'is 1 when the script fails or is stopped. A fix that needs more than about four minutes belongs in Run ' +
    'Fix Script with "Proceed in Background". A fix script of an installed store application cannot be run ' +
    'this way. --read-only and --deny-execute refuse the run, not the preview.'
  static examples = [
    '<%= config.bin %> <%= command.id %> "Backfill assignment groups"',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes',
  ]
  static flags = {
    timeout: timeoutFlag('Seconds before the script is cancelled on the instance.', 240),
    yes: Flags.boolean({char: 'y', description: 'Run it. Without it only the plan is shown.'}),
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['sys_script_fix', 'fix script', 'data fix', 'background script', 'stored script'],
    output: 'without --yes: {sysId, name, scope, recordForRollback, unloadable, script, updatedOn}; with --yes also {output[], executionHistoryId, platformError, cancelledByPlatform, warnings[]}',
    seeAlso: ['exec rollback', 'exec', 'update-set current'],
    useFor: [
      'running a fix script (sys_script_fix) that already exists on the instance',
      'reading what a fix script would run, and whether it could be undone',
    ],
    useInstead: [
      {command: 'exec', for: 'a script in a local file; this runs only scripts stored as fix script records'},
      {command: 'exec rollback', for: 'undoing a run that was recorded for rollback'},
      {command: 'metadata insert', for: 'creating a fix script record'},
    ],
  }
  static summary = 'Run a fix script that is stored on the instance, in its own scope; preview without --yes.'

  public async run(): Promise<FixScriptPlan | FixScriptRunResult> {
    const connection = [this.flags.auth ? ` --auth ${this.flags.auth}` : '', this.flags['cred-store'] ? ' --cred-store' : ''].join('')
    const runner = new FixScriptRunner(this.instance)
    const plan = await runner.plan(this.args.script)
    if (!this.flags.yes) {
      this.print(`Fix script "${plan.name}" (${plan.sysId}), updated ${plan.updatedOn} UTC`)
      this.print(`Scope: ${plan.scope}`)
      this.print(`Record for rollback: ${plan.recordForRollback ? 'yes' : 'no (it could not be undone)'}`)
      this.print(`\n${plan.script}\n`)
      this.print('Preview only; nothing ran. Add --yes to run it.')
      return plan
    }

    this.logToStderr(`Running fix script "${plan.name}" in ${plan.scope}...`)
    let result: FixScriptRunResult
    try {
      result = await cancelOnInterrupt(line => this.logToStderr(line), signal => runner.run(plan, {signal, timeoutMs: this.flags.timeout! * 1000}))
    } catch (error) {
      const finished = finishedAnyway(error, line => this.logToStderr(line))
      if (!finished) {
        if (isScriptStopped(error)) throw stoppedError(error, connection)
        if (isScriptScopeError(error)) throw new Errors.CLIError(error.message, {exit: 1, suggestions: scriptScopeSuggestions(error, connection)})
        throw error
      }

      const {cancelledByPlatform, executionHistoryId, output, platformError} = finished
      result = {...plan, cancelledByPlatform, executionHistoryId, output, platformError, warnings: []}
    }

    for (const line of result.output) this.print(line)
    for (const warning of result.warnings) this.warn(warning)
    if (result.executionHistoryId) {
      this.note(`Execution: ${result.executionHistoryId}`)
      if (plan.recordForRollback) this.note(`Undo: nex exec rollback ${result.executionHistoryId}${connection}`)
    }

    if (result.platformError || result.cancelledByPlatform) {
      this.note(result.platformError ? 'The script failed; what it wrote before that stays.' : 'The platform ended the script before it finished; what it wrote before that stays.')
      process.exitCode = 1
    }

    return result
  }

  /** To stderr, also with --json, which silences logToStderr: the execution id is what undoes a recorded run. */
  private note(line: string): void {
    console.error(line)
  }

  private print(line: string): void {
    if (!this.jsonEnabled()) this.log(line)
  }
}
