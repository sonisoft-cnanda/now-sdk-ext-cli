import {Errors, Flags} from '@oclif/core'
import {isRecordRevertError, RecordVersionManager, type RevertPlan, type RevertResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {changeLines, clean, RecordCommand, recordFlags, SYS_ID, versionLine, yesFlag} from '../../common/record-command.js'
import {cancelOnInterrupt, timeoutFlag} from '../../common/script-run.js'

export default class RecordRevert extends RecordCommand<typeof RecordRevert> {
  static description = 'Works on records that keep versions: business rules, script includes, form layouts and other ' +
    'customizations, not on data such as incidents. Without --yes nothing changes: the command shows the ' +
    'version in use, the target and the differences.\n\n' +
    '--to is a version number from nex record versions (1 is the newest) or the sys_id of a version. Without ' +
    'it the target is the newest version that an upgrade or an application installed; a record that has none ' +
    'is refused.\n\n' +
    'With --yes it does what "Revert to this version" does, and reads the result back. The revert is a change ' +
    'like any other: it is captured in your current update set, so choose that first (nex update-set use). It ' +
    'makes a new version. A warning names fields that something changed without a version; the revert ' +
    'overwrites them. Only this record is restored, not others that were changed with it.\n\n' +
    'Undo: the run is recorded, and the nex exec rollback command that undoes it goes to stderr. Needs write ' +
    'and execute permission.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --table sys_script --sys-id 0123456789abcdef0123456789abcdef --to 2',
    '<%= config.bin %> <%= command.id %> --table sys_script --sys-id 0123456789abcdef0123456789abcdef --to 2 --yes',
  ]
  static flags = {
    ...recordFlags,
    timeout: timeoutFlag('Seconds before the revert is cancelled on the instance.', 240),
    to: Flags.string({description: 'Version number from nex record versions (1 is the newest), or a version\'s sys_id. Default: the newest that an upgrade or application installed.'}),
    yes: yesFlag('Revert.'),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['revert to this version', 'restore version', 'roll back customization', 'out of the box', 'sys_update_version', 'undo change'],
    output: 'without --yes: {record, restoredSysId, from, to, changes[], changedFields[], drift[], checks[], notes[]}; with --yes: {reverted, record{table, sysId, updateName, label}, from, to, changedFields[], newVersion, unverified[], executionId}',
    seeAlso: ['record versions', 'exec rollback', 'update-set current'],
    useFor: [
      'undoing an edit to a business rule or a script include',
      'going back to the version that an upgrade or an application installed',
      'seeing what a revert would change',
    ],
    useInstead: [
      {command: 'record versions', for: 'finding the version number first, or only comparing versions'},
      {command: 'record undelete', for: 'a record that was deleted'},
      {command: 'exec rollback', for: 'undoing everything one recorded script run changed, in every table'},
      {command: 'record history', for: 'data records such as incidents: they have audit entries and no versions to revert to'},
    ],
  }
  static summary = 'Put a customization back to an earlier version; preview without --yes.'

  protected checkInput(): void {
    this.requireSysId(this.flags['sys-id'])
    const {to} = this.flags
    if (to !== undefined && !SYS_ID.test(to) && !(/^[1-9]\d{0,2}$/.test(to) && Number(to) <= 200)) {
      throw usageError('--to must be a version number from 1 to 200, or a sys_id. Nothing was sent.', [`The versions: nex record versions --table ${this.flags.table} --sys-id ${this.flags['sys-id']}${this.connection()}`])
    }
  }

  public async run(): Promise<RevertPlan | RevertResult> {
    const {flags} = this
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
