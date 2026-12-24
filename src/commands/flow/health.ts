import {Errors, Flags} from '@oclif/core'
import {FlowHealth, type FlowPublishReadiness, type FlowStatusResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, optionalFlowFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowHealthCommand extends FlowAuthoringCommand<typeof FlowHealthCommand> {
  static description = `Check whether a flow can actually run, or whether this instance can publish flows. Read-only.

With --flow: Published (a master snapshot), Engine version 2, Active, exactly one stored trigger (a record
trigger with a table), and a trigger condition that is not empty (an empty one never fires). Trigger
registrations are informational. With --instance: the activation endpoint the Now SDK needs to publish flows
(a missing one is swallowed by the SDK, so a deploy reports success while every flow stays inert).

One line per check: ok, FAIL or info. Exit code 1 when the result is not ok.
(nex flow status is something else: the status of one execution context.)`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -f "P1 incident note" --json --auth dev',
    '<%= config.bin %> <%= command.id %> --instance --auth dev',
  ]
  static flags = {
    flow: optionalFlowFlag,
    instance: Flags.boolean({description: 'Check whether this instance can publish flows, instead of one flow.', exclusive: ['flow']}),
  }

  public async run(): Promise<FlowPublishReadiness | FlowStatusResult> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
    const health = new FlowHealth(this.instance)
    let result: FlowPublishReadiness | FlowStatusResult
    if (flags.instance) {
      result = await health.checkPublishReadiness()
      this.print(display.readiness(result))
    } else {
      if (!flags.flow) throw new Errors.CLIError('Pass --flow, or --instance for the publish readiness of this instance.')
      const status = await health.getStatus(await this.resolveFlowSysId(flags.flow))
      this.print(display.health(status))
      result = status
    }

    if (!result.ok) process.exitCode = 1
    return result
  }
}
