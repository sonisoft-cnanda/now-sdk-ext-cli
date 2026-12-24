import {Args, Errors, Flags} from '@oclif/core'
import {type FixScriptPlan, FixScriptRunner, type FixScriptRunResult} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {cancelOnInterrupt, finishedAnyway, isScriptStopped, stoppedError, timeoutFlag} from '../../common/script-run.js'
import {isScriptScopeError, scriptScopeSuggestions} from '../../common/script-scope-error.js'

export default class ExecFixScript extends AuthenticatedCommand<typeof ExecFixScript> {
  static args = {
    script: Args.string({description: 'sys_id or exact name of the fix script (sys_script_fix).', required: true}),
  }
static description = `Run a stored fix script now, in its own scope and with its own "Record for rollback" setting.

Without --yes this only shows the script and how it would run. The script is sent unchanged through Scripts -
Background, so no fix script log is written. Customizations it makes are captured in your current update set.
Ctrl-C and --timeout cancel it on the instance. A fix that needs more than about four minutes belongs in the
platform's Run Fix Script with "Proceed in Background".`
  static examples = [
    '<%= config.bin %> <%= command.id %> "Backfill assignment groups" --auth dev',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes --auth dev',
  ]
  static flags = {
    timeout: timeoutFlag('Seconds before the script is cancelled on the instance.', 240),
    yes: Flags.boolean({char: 'y', description: 'Run it. Without it only the plan is shown.'}),
  }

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
        if (isScriptScopeError(error)) throw new Errors.CLIError(error.message, {exit: 2, suggestions: scriptScopeSuggestions(error, connection)})
        throw error
      }

      const {cancelledByPlatform, executionHistoryId, output, platformError} = finished
      result = {...plan, cancelledByPlatform, executionHistoryId, output, platformError, warnings: []}
    }

    for (const line of result.output) this.print(line)
    for (const warning of result.warnings) this.warn(warning)
    if (result.executionHistoryId) {
      this.logToStderr(`Execution: ${result.executionHistoryId}`)
      if (plan.recordForRollback) this.logToStderr(`Undo: nex exec rollback ${result.executionHistoryId}${connection}`)
    }

    if (result.platformError || result.cancelledByPlatform) {
      this.logToStderr(result.platformError ? 'The script failed; what it wrote before that stays.' : 'The platform ended the script before it finished; what it wrote before that stays.')
      process.exitCode = 1
    }

    return result
  }

  private print(line: string): void {
    if (!this.jsonEnabled()) this.log(line)
  }
}
