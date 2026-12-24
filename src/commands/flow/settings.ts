import {Errors, Flags} from '@oclif/core'
import {type FlowExecutionSetting, FlowExecutionSettings, type FlowSettingsResult, type FlowSettingTarget} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, optionalFlowFlag, SYS_ID} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

/** The read of a target's settings: `setting` is null when the target has no settings row (instance defaults apply). */
export interface FlowSettingsRead {
  setting: FlowExecutionSetting | null
  target: FlowSettingTarget
}

export default class FlowSettings extends FlowAuthoringCommand<typeof FlowSettings> {
  static description = `Read or set the reporting and logging levels of a flow, subflow or custom action.

Without --reporting or --logging, prints the current levels (--json: {target, setting}, setting null when
the target has no settings row). With them, prints the change as a preview and
writes nothing unless --write is given; then only the changed levels are written (one row,
sys_flow_execution_setting) and read back. Exit code 1 when the write was not verified. A level cannot be
cleared back to the instance default. Capture of these rows in an update set is not claimed.
FULL and TRACE keep step input and output values: lower the level again when done.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --reporting FULL --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --reporting FULL --logging DEBUG --write --auth dev',
    '<%= config.bin %> <%= command.id %> --action 0123456789abcdef0123456789abcdef --reporting BASIC --write --json --auth dev',
  ]
  static flags = {
    action: Flags.string({description: 'Custom action sys_id, instead of --flow.', exclusive: ['flow']}),
    flow: optionalFlowFlag,
    logging: Flags.option({description: 'Logging level to set.', options: ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const})(),
    reporting: Flags.option({description: 'Reporting level to set.', options: ['OFF', 'BASIC', 'FULL', 'TRACE'] as const})(),
    write: Flags.boolean({description: 'Write the change. Without it, the change is only previewed.'}),
  }

  public async run(): Promise<FlowSettingsRead | FlowSettingsResult> {
    const {flags} = this
    const target = await this.target()
    const settings = new FlowExecutionSettings(this.instance)
    const display = new FlowAuthoringDisplayService()
    if (flags.reporting === undefined && flags.logging === undefined) {
      if (flags.write) throw new Errors.CLIError('--write needs --reporting or --logging.')
      const row = await settings.get(target)
      this.print([`Settings of ${target.kind} ${target.sysId}: ${display.settingRow(row)}`])
      // Always an object: oclif prints nothing under --json for a null result, so a missing row is setting: null.
      return {setting: row, target}
    }

    const result = await settings.set(target, {logging: flags.logging, reporting: flags.reporting, write: flags.write})
    this.print(display.settings(result))
    if (result.written && result.verified !== true) process.exitCode = 1
    return result
  }

  private async target(): Promise<FlowSettingTarget> {
    const {action, flow} = this.flags
    if (action !== undefined) {
      if (!SYS_ID.test(action)) throw new Errors.CLIError('--action must be a 32-character sys_id.')
      return {kind: 'action', sysId: action}
    }

    if (flow === undefined) throw new Errors.CLIError('Pass --flow, or --action for a custom action.')
    const resolved = await this.resolveFlowTarget(flow)
    return {kind: resolved.type, sysId: resolved.sysId}
  }
}
