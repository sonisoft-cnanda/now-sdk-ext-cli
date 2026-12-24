import {Errors, Flags} from '@oclif/core'
import {type ActivateArtifactsResult, FlowPublisher, type PublishFlowResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, fullFlag, optionalFlowFlag, slim, SYS_ID, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowPublish extends FlowAuthoringCommand<typeof FlowPublish> {
  static description = `Publish a flow or subflow the way Flow Designer's Activate button does, or activate custom actions.

With --flow, the definition is published as it is saved, then proven: an Activate/Publish version row, the
record read back active with a master snapshot, and the update-set capture of the publish (a status other
than captured is a warning; --no-verify-capture skips that check). From then on the flow's trigger runs it.

With --action (repeatable), custom actions are activated in one call; exit code 1 when any of them failed.
--allow-script-fallback publishes through a background script when the instance has no activation endpoint.

Publishing needs write and execute: --read-only and --deny-execute refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -f "P1 incident note" --update-set 0123456789abcdef0123456789abcdef --json --auth dev',
    '<%= config.bin %> <%= command.id %> --action 0123456789abcdef0123456789abcdef --action fedcba9876543210fedcba9876543210 --auth dev',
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

  public async run(): Promise<ActivateArtifactsResult | PublishFlowResult> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
    const publisher = new FlowPublisher(this.instance)
    if (flags.action) {
      const bad = flags.action.filter(id => !SYS_ID.test(id))
      if (bad.length > 0) throw new Errors.CLIError(`--action takes sys_ids: ${bad.join(', ')}`)
      await this.expectUpdateSet(flags['update-set'])
      const result = await publisher.activateArtifacts({actionSysIds: flags.action, allowScriptFallback: flags['allow-script-fallback']})
      this.print(display.activation(result))
      if (result.summary.failed > 0 || result.results.some(entry => !entry.success)) process.exitCode = 1
      return result
    }

    if (!flags.flow) throw new Errors.CLIError('Pass --flow, or --action for custom actions.')
    const flowSysId = await this.resolveFlowSysId(flags.flow)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Publishing ${flowSysId}`])
    const result = await publisher.publish({flowSysId, verifyCapture: flags['verify-capture']})
    this.print(display.publish(result))
    return slim(result, flags.full)
  }
}
