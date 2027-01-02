import {Flags} from '@oclif/core'
import {FlowRecordTester} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {usageError} from '../../common/exit-codes.js'
import {FlowAuthoringCommand, flowFlag, mayHoldInputs, parseErrorHidingInputs, requireSysIdFlag, slim} from '../../common/flow-authoring-command.js'
import {readInputs} from '../../common/flow-debug-command.js'
import {flowRunHints, writeHints} from '../../common/hints.js'
import {type UsageSource} from '../../common/usage-errors.js'
import {FlowAuthoringDisplayService, type FlowTestReport, hideTestInputs} from '../../services/flow-authoring-display.service.js'

export default class FlowTestRecord extends FlowAuthoringCommand<typeof FlowTestRecord> {
  static description = 'This runs the flow for real: its actions change records, send notifications and call integrations. Use a ' +
    'scratch record. The flow need not be published; it runs as it is saved.\n\n' +
    '--record is for a flow with a created, updated, or created-or-updated trigger: the record must be in the ' +
    'table of the trigger. Even for a created trigger, this uses an existing record; it does not insert the trigger record or prove a user can create it. ' +
    'nex does not check the trigger condition against the record; nex flow why does. ' +
    '--inputs is for a subflow.\n\n' +
    'Without --wait the command returns when the run was accepted. With --wait it follows the run until it ' +
    'ends or --timeout passes; the run is never cancelled. The exit code is 1 when the test was not accepted ' +
    'or the run failed, and with --wait also when the run was not seen to pass.\n\n' +
    'The --inputs values are never printed or returned: where the instance repeats one, "[hidden: --inputs ' +
    'value]" is shown (a value under 4 characters only where the whole text equals it; a value the instance ' +
    're-encodes or splits is not recognised). An output of a password type, with a credential-like name or ' +
    'not declared by the subflow is shown as [redacted]. Needs write and execute permission: --read-only and ' +
    '--deny-execute refuse it.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --record 0123456789abcdef0123456789abcdef --wait',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --inputs \'{"ticket_number":"INC0010001"}\' --wait --json',
  ]
  static flags = {
    flow: flowFlag,
    inputs: Flags.string({char: 'i', description: 'Subflow inputs as a JSON object, or @file.', exclusive: ['record']}),
    'payload-shape': Flags.option({default: 'full' as const, description: 'Body of the test request (full: as Flow Designer sends it).',
      options: ['full', 'core'] as const})(),
    record: Flags.string({char: 'r', description: 'sys_id of the record to run the flow against (in the trigger\'s table).', exclusive: ['inputs']}),
    timeout: Flags.integer({default: 60, description: 'With --wait: seconds to wait for the run to end, 1 to 3600.', max: 3600, min: 1}),
    wait: Flags.boolean({description: 'Wait for the run to end and report whether it passed.'}),
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['test flow', 'try flow', 'draft flow', 'run against a record', 'test button', 'test subflow'],
    output: '{success, contextId, flow{sysId, name, type, scope}, trigger, recordSysId, dispatched, status, passed, execution{state, errorMessage, runTimeMs}, outputs, timedOut, contextReads, contextReadError, outputsReadError, errorMessage}: success means accepted, passed means the run worked',
    seeAlso: ['flow report', 'flow details', 'flow publish'],
    useFor: [
      'trying a draft flow against an incident before publishing it',
      'testing a subflow with inputs, published or not',
      'a test that ends with pass or fail',
    ],
    useInstead: [
      {command: 'flow test', for: 'a flow with another kind of trigger, whose trigger values you supply yourself; it returns a context id and not whether the run passed'},
      {command: 'flow run', for: 'running a published flow by its scoped name, with inputs'},
      {command: 'flow debug run', for: 'stopping at a step to see its data'},
      {command: 'flow why', for: 'whether the trigger condition matches a record, without running anything'},
      {command: 'flow action-type test', for: 'a custom action on its own'},
      {command: 'atf', for: 'Automated Test Framework tests'},
    ],
  }
  static summary = 'Test a flow against one record, or a subflow with inputs, and say whether it passed.'
/** Read once, by checkInput(): an @file that is a pipe has nothing left for a second read. */
  private inputs?: Record<string, unknown>

  protected checkInput(): void {
    super.checkInput()
    const {inputs, record} = this.flags
    if (record === undefined && inputs === undefined) throw usageError('Pass --record for a flow, or --inputs for a subflow.', ['A subflow without inputs: --inputs \'{}\''])
    requireSysIdFlag('record', record, 'The sys_id of a task by its number: nex task find --number INC0010001')
    if (inputs !== undefined) this.inputs = readInputs(inputs, [], false)
  }

  /**
   * oclif's parse errors quote argv (a -r/-i conflict message holds the whole --inputs value) and carry the
   * parse input and output, which --json serializes. When --inputs may have been given, replace any of them with
   * a usage error that holds none of that.
   */
  public async init(): Promise<void> {
    try {
      await super.init()
    } catch (error) {
      if (this.flags !== undefined || !namesInputs(this.argv)) throw error
      const both = this.argv.some(token => /^(-r|--record)(=|$)/.test(token) || /^-r./.test(token))
      throw parseErrorHidingInputs({...(this.ctor as UsageSource), id: this.id} as UsageSource, both ? '--record and --inputs cannot be used together: --record tests a flow, --inputs a subflow.' : undefined)
    }
  }

  public async run(): Promise<FlowTestReport> {
    const {flags} = this
    const common = {flowId: flags.flow, payloadShape: flags['payload-shape'], timeoutSeconds: flags.timeout, wait: flags.wait}
    const tester = new FlowRecordTester(this.instance)
    this.print(['Test-running for real: the flow\'s actions take effect.'])
    const inputs = this.inputs ?? {}
    const result = flags.record === undefined
      ? await tester.testSubflow({...common, inputs})
      : await tester.testFlowWithRecord({...common, recordSysId: flags.record})
    // One projection for both the text and the --json document: the instance can echo the inputs back.
    const report = hideTestInputs(slim(result, false), inputs)
    this.print(new FlowAuthoringDisplayService().test(report, flags.wait))
    // With --wait the run has to be seen to pass: a timeout or an unreadable context is not a pass, even when
    // the dispatch answer itself reported one.
    const unconfirmed = flags.wait && (result.passed !== true || result.timedOut === true || Boolean(result.contextReadError))
    if (!result.success || unconfirmed || result.passed === false) process.exitCode = 1
    writeHints(flowRunHints(report.contextId, 'nex', {connection: this.connection(), failed: result.passed === false}))
    return report
  }
}

/** Whether argv may hold --inputs / -i, in any of its spellings, so oclif's parse errors may quote its value. */
function namesInputs(argv: string[]): boolean {
  return mayHoldInputs(argv) || argv.some(token => token.startsWith('-i'))
}
