import {Flags} from '@oclif/core'
import {type ActivateArtifactsResult, FlowPublisher, type PublishFlowResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {FlowAuthoringCommand, fullFlag, optionalFlowFlag, slim, SYS_ID, updateSetFlag} from '../../common/flow-authoring-command.js'
import {writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowPublish extends FlowAuthoringCommand<typeof FlowPublish> {
  static description = 'With --flow, publishes the definition as it is saved, as the Activate button of Flow Designer does, then ' +
    'reads back that the flow is active with a published snapshot. From then on its trigger runs it for real. ' +
    'An already published flow gets its saved changes this way.\n\n' +
    'The publish is captured in your current update set, which must be In progress and not a Default set; a ' +
    'capture that could not be confirmed is a warning. --no-verify-capture skips both checks. If the outcome ' +
    'is reported as unknown, check with nex flow health before trying again.\n\n' +
    'With --action (repeatable), activates custom actions in one call; the exit code is 1 when any of them ' +
    'failed, and update-set capture is not checked. --allow-script-fallback does it with a background script ' +
    'when the instance has no activation endpoint.\n\n' +
    'Needs write and execute permission: --read-only and --deny-execute refuse it. nex has no command that ' +
    'deactivates a flow; do that in Flow Designer.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --update-set 0123456789abcdef0123456789abcdef --json',
    '<%= config.bin %> <%= command.id %> --action 0123456789abcdef0123456789abcdef --action fedcba9876543210fedcba9876543210',
  ]
  static flags = {
    action: Flags.string({description: 'Custom action sys_id to activate. Repeatable.', exclusive: ['flow'], multiple: true}),
    'allow-script-fallback': Flags.boolean({dependsOn: ['action'],
      description: 'With --action: when the activation endpoint does not exist, publish through a background script.'}),
    flow: optionalFlowFlag,
    full: fullFlag,
    'update-set': updateSetFlag,
    'verify-capture': Flags.boolean({allowNo: true, default: true, description: 'Check the update set before publishing and verify capture afterwards.'}),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['activate flow', 'go live', 'deploy flow', 'turn on', 'flow designer', 'publish action', 'snapshot'],
    output: '--flow: {flowSysId, type, via, scope, active, masterSnapshot, status, version, lease, captureContext, capture{status, ...}, warnings[]}; --action: {via, httpStatus, summary{total, succeeded, failed}, results[{sysId, name, success, message, errorMessage, raw}]}',
    seeAlso: ['flow health', 'flow test-record', 'flow runs', 'update-set current'],
    useFor: [
      'making a draft flow or subflow live',
      'making saved changes to a published flow take effect',
      'activating custom actions',
    ],
    useInstead: [
      {command: 'flow update', for: 'changing the flow first; this publishes what is saved'},
      {command: 'flow create', for: 'a flow that does not exist yet'},
      {command: 'flow copy-verified', for: 'a copy to change, with the original left live'},
      {command: 'flow test-record', for: 'trying a draft without publishing it'},
      {command: 'flow run', for: 'running a flow that is already published'},
      {command: 'workflow publish', for: 'a legacy Workflow Editor workflow'},
    ],
  }
  static summary = 'Publish a flow or subflow so that it goes live, or activate custom actions.'

  protected checkInput(): void {
    super.checkInput()
    const {action, flow} = this.flags
    if (!action && !flow) throw usageError('Pass --flow, or --action for custom actions.', ['nex flow publish --flow <sys_id or exact name>'])
    const bad = (action ?? []).filter(id => !SYS_ID.test(id))
    if (bad.length > 0) {
      throw usageError(`--action takes sys_ids: ${bad.join(', ')}`, ['Custom actions with their sys_ids: nex query --table sys_hub_action_type_definition --fields sys_id,name'])
    }
  }

  public async run(): Promise<ActivateArtifactsResult | PublishFlowResult> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
    const publisher = new FlowPublisher(this.instance)
    if (flags.action) {
      await this.expectUpdateSet(flags['update-set'])
      const result = await publisher.activateArtifacts({actionSysIds: flags.action, allowScriptFallback: flags['allow-script-fallback']})
      this.print(display.activation(result))
      if (result.summary.failed > 0 || result.results.some(entry => !entry.success)) process.exitCode = 1
      return result
    }

    const flowSysId = await this.resolveFlowSysId(flags.flow!)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Publishing ${flowSysId}`])
    const result = await publisher.publish({flowSysId, verifyCapture: flags['verify-capture']})
    this.print(display.publish(result))
    writeHints([`it is live. Its runs: nex flow runs --flow ${flowSysId}${this.connection()}`])
    return slim(result, flags.full)
  }
}
