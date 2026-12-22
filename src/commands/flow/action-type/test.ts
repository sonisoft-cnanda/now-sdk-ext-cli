import {Flags} from '@oclif/core'
import {ActionDesigner, type ActionTestResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand} from '../../../common/flow-authoring-command.js'
import {parseInputs} from '../../../common/flow-debug-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeTest extends FlowAuthoringCommand<typeof FlowActionTypeTest> {
  static description = `Test-run a custom action with inputs, the way Flow Designer's Test button does.

THIS RUNS THE ACTION'S STEPS FOR REAL: scripts run and records change. Without --wait, prints the run's
context id. With --wait, follows the run until it completes (or --timeout passes; the run is not cancelled)
and prints its outputs; a failed run, or a declared output without a value, is an error.
Needs write and execute: --read-only and --deny-execute refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --inputs \'{"message":"hi"}\' --wait --auth dev',
    '<%= config.bin %> <%= command.id %> -i 0123456789abcdef0123456789abcdef --inputs @inputs.json --wait --json --auth dev',
  ]
  static flags = {
    inputs: Flags.string({description: 'Action inputs as a JSON object, or @file. Default {}.'}),
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    timeout: Flags.integer({default: 60, description: 'With --wait: seconds to wait for the run.', max: 3600, min: 1}),
    wait: Flags.boolean({description: 'Wait for the run and read its outputs.'}),
  }

  public async run(): Promise<ActionTestResult> {
    const {flags} = this
    const inputs = await parseInputs(flags.inputs, [])
    this.print(['Test-running for real: the action\'s steps take effect.'])
    const result = await new ActionDesigner(this.instance).testAction({
      actionSysId: flags['sys-id'], inputs, scope: flags.scope, timeoutSeconds: flags.timeout, wait: flags.wait,
    })
    this.print(new FlowAuthoringDisplayService().actionTest(result))
    return result
  }
}
