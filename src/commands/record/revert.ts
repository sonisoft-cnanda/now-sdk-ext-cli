import {Errors, Flags} from '@oclif/core'
import {isRecordRevertError, RecordVersionManager, type RevertPlan, type RevertResult} from '@sonisoft/now-sdk-ext-core'

import {changeLines, clean, RecordCommand, recordFlags, SYS_ID, versionLine, yesFlag} from '../../common/record-command.js'
import {cancelOnInterrupt, timeoutFlag} from '../../common/script-run.js'

export default class RecordRevert extends RecordCommand<typeof RecordRevert> {
  static description = `Revert a customization to an earlier version, as "Revert to this version" does.

Without --yes only shows what would change. Without --to it goes back to the newest version that an upgrade or
application installed. The revert is captured in your CURRENT UPDATE SET, so select the right one first
(nex update-set). The run is recorded: nex exec rollback <execution> can undo it.

A warning names fields that something changed without a version; the revert overwrites them.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_script --sys-id 0123456789abcdef0123456789abcdef --to 2 --auth dev',
    '<%= config.bin %> <%= command.id %> -t sys_script -s 0123456789abcdef0123456789abcdef --to 2 --yes --auth dev',
  ]
  static flags = {
    ...recordFlags,
    timeout: timeoutFlag('Seconds before the revert is cancelled on the instance.', 240),
    to: Flags.string({description: 'Version number from nex record versions (1 is the newest), or a version\'s sys_id.'}),
    yes: yesFlag('Revert.'),
  }

  public async run(): Promise<RevertPlan | RevertResult> {
    const {flags} = this
    this.requireSysId(flags['sys-id'])
    if (flags.to !== undefined && !SYS_ID.test(flags.to) && !(/^[1-9]\d{0,2}$/.test(flags.to) && Number(flags.to) <= 200)) throw new Errors.CLIError('--to must be a version number from 1 to 200, or a sys_id. Nothing was sent.', {exit: 2})
    const to = flags.to === undefined ? undefined : SYS_ID.test(flags.to) ? flags.to : Number(flags.to)
    const manager = new RecordVersionManager(this.instance)
    const plan = await manager.planRevert(flags.table, flags['sys-id'], to)
    this.print(`${clean(plan.record.label)} (${plan.record.updateName})`, `In use: ${versionLine(plan.from)}`, `Target: ${versionLine(plan.to)}`, 'Changes, from the one in use to the target:', ...changeLines(plan.changes), ...plan.notes)
    if (plan.drift.length > 0) this.note(`WARNING: changed without a version, and overwritten by the revert: ${plan.drift.join(', ')}`)
    if (!flags.yes) {
      this.print('Preview only; nothing was changed. Add --yes to revert.')
      return plan
    }

    let result: RevertResult
    try {
      result = await this.change(() => cancelOnInterrupt(line => this.note(line), signal => manager.applyRevert(plan, {signal, timeoutMs: flags.timeout! * 1000}), 'cancelling the revert on the instance'))
    } catch (error) {
      if (!isRecordRevertError(error)) throw error
      throw new Errors.CLIError(error.message, {code: error.reason, exit: 1, suggestions: [`See its versions: nex record versions -t ${plan.record.table} -s ${plan.record.sysId}${this.connection()}`]})
    }

    this.print(`Reverted; read back. New version ${result.newVersion}, captured in your current update set.`)
    if (result.record.sysId !== flags['sys-id']) this.print(`The record now has the sys_id ${result.record.sysId}.`)
    if (result.unverified.length > 0) this.note(`Not readable, so not checked: ${result.unverified.join(', ')}`)
    if (result.executionId) this.note(`Undo: nex exec rollback ${result.executionId}${this.connection()}`)
    return result
  }
}
