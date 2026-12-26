import {Args, Errors, Flags} from '@oclif/core'
import {ScriptRollbackManager, type ScriptRollbackPlan, type ScriptRollbackResult} from '@sonisoft/now-sdk-ext-core'

import {AuthenticatedCommand} from '../../common/authenticated-command.js'
import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {isRollbackUnknown, rollbackLines, timeoutFlag} from '../../common/script-run.js'

export default class ExecRollback extends AuthenticatedCommand<typeof ExecRollback> {
  static args = {
    execution: Args.string({description: 'sys_id of the script execution, as nex exec --rollback prints it.', required: true}),
  }
  static description = 'Without --yes nothing changes: the command shows who ran the script and when, and how many inserts, ' +
    'updates and deletes would be reverted in each table.\n\n' +
    'With --yes the rollback of the platform runs: inserted records are deleted, updated ones restored, and ' +
    'deleted ones brought back with their sys_id. Records that anything else has changed since are left as ' +
    'they are. A rollback cannot itself be undone with nex.\n\n' +
    'Only a recorded run can be undone: one made with nex exec --rollback, by a fix script with "Record for ' +
    'rollback", or by nex record revert. A run that was not recorded, wrote nothing or was already rolled ' +
    'back is refused.\n\n' +
    'Needs the admin role, and write permission but not execute. The rollback carries on by itself when ' +
    '--timeout passes. If the outcome is reported as unknown, check the record it names before trying again.'
  static examples = [
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> 0123456789abcdef0123456789abcdef --yes',
  ]
  static flags = {
    timeout: timeoutFlag('Seconds to follow the rollback. It carries on by itself after that.', 120, 3600),
    yes: Flags.boolean({char: 'y', description: 'Roll back. Without it only the plan is shown.'}),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['undo script', 'revert', 'roll back', 'background script', 'script execution history', 'sys_rollback_context'],
    output: '{executionId, started, executedBy, script, rollbackContext{sysId, number, state}, operations[{table, operation, count}], total}; with --yes also {progressId, rolledBack}',
    seeAlso: ['exec', 'exec fix-script', 'record revert'],
    useFor: [
      'undoing what nex exec --rollback changed',
      'undoing a nex record revert',
      'seeing which tables a recorded script run changed',
    ],
    useInstead: [
      {command: 'record undelete', for: 'a deleted record when the delete was not a recorded script run'},
      {command: 'record revert', for: 'one customization back to an earlier version, however it was changed'},
    ],
  }
  static summary = 'Undo a background script run that was recorded for rollback; preview without --yes.'

  protected checkInput(): void {
    if (!/^[0-9a-f]{32}$/.test(this.args.execution)) {
      throw usageError('The execution must be a 32-character sys_id. Nothing was changed.', ['nex exec --rollback prints it on stderr after the run, as "Execution: <sys_id>".'])
    }
  }

  public async run(): Promise<ScriptRollbackPlan | ScriptRollbackResult> {
    const {execution} = this.args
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
