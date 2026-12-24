import {Args, Errors, Flags} from '@oclif/core'
import {ScriptRollbackManager, type ScriptRollbackPlan, type ScriptRollbackResult} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {isRollbackUnknown, rollbackLines, timeoutFlag} from '../../common/script-run.js'

export default class ExecRollback extends AuthenticatedCommand<typeof ExecRollback> {
  static args = {
    execution: Args.string({description: 'sys_id of the script execution, as nex exec --rollback prints it.', required: true}),
  }
static description = `Undo a background script run that was recorded for rollback.

Without --yes this only shows what would be reverted. With --yes the platform's own rollback runs: inserted
records are deleted, updated ones restored, and deleted ones brought back with their sys_id. Records that
anything else has changed since are left as they are. The run must have been made with nex exec --rollback (or
from a fix script with "Record for rollback").

Needs the admin role and write, not execute. If the result says the outcome is unknown, check the record it
names before trying again.`
  static examples = [
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes --auth dev',
  ]
  static flags = {
    timeout: timeoutFlag('Seconds to follow the rollback. It carries on by itself after that.', 120, 3600),
    yes: Flags.boolean({char: 'y', description: 'Roll back. Without it only the plan is shown.'}),
  }

  public async run(): Promise<ScriptRollbackPlan | ScriptRollbackResult> {
    const {execution} = this.args
    if (!/^[0-9a-f]{32}$/.test(execution)) throw new Errors.CLIError('The execution must be a 32-character sys_id. Nothing was changed.', {exit: 2})
    const manager = new ScriptRollbackManager(this.instance)
    const plan = await manager.previewRollback(execution)
    if (!this.jsonEnabled()) for (const line of rollbackLines(plan)) this.log(line)
    if (!this.flags.yes) {
      if (!this.jsonEnabled()) this.log('Preview only; nothing was changed. Add --yes to roll it back.')
      return plan
    }

    try {
      const result = await manager.runRollback(plan, {timeoutMs: this.flags.timeout! * 1000})
      if (!this.jsonEnabled()) this.log(`Rolled back ${result.total} recorded operation(s). Records changed since by anything else were left as they are.`)
      return result
    } catch (error) {
      if (isRollbackUnknown(error)) throw new Errors.CLIError(error.message, {code: 'rollback_outcome_unknown', exit: 1})
      throw error
    }
  }
}
