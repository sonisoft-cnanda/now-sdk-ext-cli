import {Flags} from '@oclif/core'
import {type FlowExecutionSetting, FlowExecutionSettings, type FlowSettingsResult, type FlowSettingTarget} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {FlowAuthoringCommand, optionalFlowFlag, requireSysIdFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

/** The read of a target's settings: `setting` is null when the target has no settings row (instance defaults apply). */
export interface FlowSettingsRead {
  setting: FlowExecutionSetting | null
  target: FlowSettingTarget
}

export default class FlowSettings extends FlowAuthoringCommand<typeof FlowSettings> {
  static description = 'Without --reporting or --logging it prints the current levels; a flow with no setting of its own uses ' +
    'the defaults of the instance. With one of them it shows the change and writes nothing unless --write is ' +
    'given. Only the changed levels are written (one sys_flow_execution_setting row), then read back; the ' +
    'exit code is 1 when that did not confirm them.\n\n' +
    'Reporting decides what nex flow details can show afterwards: OFF keeps no step data, BASIC the state and ' +
    'duration of steps, FULL and TRACE also the input and output values. Those can hold personal data and ' +
    'secrets, so lower the level again when done. It applies to later runs, not to past ones. A subflow or an ' +
    'action that runs inside a flow uses the setting of the flow.\n\n' +
    'A level cannot be cleared back to the default of the instance. Whether the setting is captured in an ' +
    'update set is not known and not checked.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note"',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --reporting FULL --logging DEBUG --write',
    '<%= config.bin %> <%= command.id %> --action 0123456789abcdef0123456789abcdef --reporting BASIC --write --json',
  ]
  static flags = {
    action: Flags.string({description: 'Custom action sys_id, instead of --flow.', exclusive: ['flow']}),
    flow: optionalFlowFlag,
    logging: Flags.option({description: 'Logging level to set: DEBUG (most) to ERROR (least).', options: ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const})(),
    reporting: Flags.option({description: 'Reporting level to set: how much of each step a run keeps.', options: ['OFF', 'BASIC', 'FULL', 'TRACE'] as const})(),
    write: Flags.boolean({description: 'Write the change. Without it, the change is only previewed.'}),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['reporting level', 'logging level', 'flow execution setting', 'step data missing', 'trace', 'debug logging'],
    output: 'without a level: {target{kind, sysId}, setting{sysId, reporting, logging}}, setting null when there is none; with one: {target, before, changes, written, verified, after, verificationError, notes[]}',
    seeAlso: ['flow details', 'flow report', 'flow logs'],
    useFor: [
      'making a flow keep the input and output values of its steps',
      'why a run shows no step data',
      'lowering the level again after debugging',
    ],
    useInstead: [
      {command: 'flow update', for: 'the flow itself: trigger, steps and inputs'},
      {command: 'flow health', for: 'whether the flow is published and can run'},
      {command: 'flow unlock', for: 'an edit lock on the flow'},
      {command: 'flow debug run', for: 'the step data of one new run, with no setting to change'},
    ],
  }
  static summary = 'Show or set how much a flow, subflow or custom action records of its runs.'

  protected checkInput(): void {
    super.checkInput()
    const {action, flow, logging, reporting, write} = this.flags
    requireSysIdFlag('action', action)
    if (action === undefined && flow === undefined) throw usageError('Pass --flow, or --action for a custom action.', ['nex flow settings --flow <sys_id or exact name>'])
    if (write && reporting === undefined && logging === undefined) {
      throw usageError('--write needs --reporting or --logging.', ['Leave --write out to show the current levels.'])
    }
  }

  public async run(): Promise<FlowSettingsRead | FlowSettingsResult> {
    const {flags} = this
    const target = await this.target()
    const settings = new FlowExecutionSettings(this.instance)
    const display = new FlowAuthoringDisplayService()
    if (flags.reporting === undefined && flags.logging === undefined) {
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
    if (action !== undefined) return {kind: 'action', sysId: action}
    const resolved = await this.resolveFlowTarget(flow!)
    return {kind: resolved.type, sysId: resolved.sysId}
  }
}
