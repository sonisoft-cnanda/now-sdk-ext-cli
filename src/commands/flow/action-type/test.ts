import {Flags} from '@oclif/core'
import {ActionDesigner, ActionDesignError} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {FlowAuthoringCommand, mayHoldInputs, parseErrorHidingInputs} from '../../../common/flow-authoring-command.js'
import {readInputs} from '../../../common/flow-debug-command.js'
import {flowRunHints, writeHints} from '../../../common/hints.js'
import {type UsageSource} from '../../../common/usage-errors.js'
import {actionTestError, type ActionTestReport, actionTestReport, FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeTest extends FlowAuthoringCommand<typeof FlowActionTypeTest> {
  static description = 'This runs the steps of the action for real: scripts run and records change. The action need not be ' +
    'activated; it runs as it is saved.\n\n' +
    'Without --wait it returns the context id of the run and no outcome. With --wait it follows the run until ' +
    'it completes or --timeout passes (the run is not cancelled) and prints the outputs; a failed run, a ' +
    'timeout, or a declared output without a value exits 1.\n\n' +
    'An output of a password type, with a credential-like name or not declared by the action is shown as ' +
    '[redacted], and a value of --inputs that the instance repeats as "[hidden: --inputs value]". Needs write ' +
    'and execute permission: --read-only and --deny-execute refuse it.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --inputs \'{"message":"hi"}\' --wait',
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --inputs @inputs.json --wait --json',
  ]
  static flags = {
    inputs: Flags.string({description: 'Action inputs as a JSON object, or @file. Default {}.'}),
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    timeout: Flags.integer({default: 60, description: 'With --wait: seconds to wait for the run, 1 to 3600.', max: 3600, min: 1}),
    wait: Flags.boolean({description: 'Wait for the run and read its outputs.'}),
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['test action', 'try action', 'action designer', 'draft action', 'script step'],
    output: '{contextId, status, state, outputs}: outputs maps each name to {value, displayValue, hasValue}, and is null without --wait',
    seeAlso: ['flow report', 'flow action-type show', 'flow publish'],
    useFor: [
      'trying a custom action before activating it',
      'what an action returns for given inputs',
    ],
    useInstead: [
      {command: 'flow action', for: 'running an action by its scoped name, through the API that scripts use, rather than testing its saved definition by sys_id'},
      {command: 'flow test-record', for: 'a whole flow against a record, or a subflow'},
      {command: 'exec', for: 'a script that is not in an action'},
    ],
  }
  static summary = 'Test a custom action with inputs, as the Test button of Flow Designer does.'
/** Read once, by checkInput(): an @file that is a pipe has nothing left for a second read. */
  private inputs?: Record<string, unknown>

  protected checkInput(): void {
    super.checkInput()
    this.inputs = readInputs(this.flags.inputs, [], false)
  }

  public async init(): Promise<void> {
    try {
      await super.init()
    } catch (error) {
      if (this.flags !== undefined || !mayHoldInputs(this.argv)) throw error
      throw parseErrorHidingInputs({...(this.ctor as UsageSource), id: this.id} as UsageSource)
    }
  }

  public async run(): Promise<ActionTestReport> {
    const {flags} = this
    const inputs = this.inputs ?? {}
    this.print(['Test-running for real: the action\'s steps take effect.'])
    let report: ActionTestReport
    try {
      report = actionTestReport(await new ActionDesigner(this.instance).testAction({
        actionSysId: flags['sys-id'], inputs, scope: flags.scope, timeoutSeconds: flags.timeout, wait: flags.wait,
      }), inputs)
    } catch (error) {
      throw error instanceof ActionDesignError ? actionTestError(error, inputs) : error
    }

    this.print(new FlowAuthoringDisplayService().actionTest(report))
    writeHints(flowRunHints(report.contextId, 'nex', {connection: this.connection()}))
    return report
  }
}
