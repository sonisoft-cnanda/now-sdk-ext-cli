import {Errors, Flags} from '@oclif/core'
import {FlowRecordTester} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, flowFlag, slim, SYS_ID} from '../../common/flow-authoring-command.js'
import {parseInputs} from '../../common/flow-debug-command.js'
import {FlowAuthoringDisplayService, type FlowTestReport, hideTestInputs} from '../../services/flow-authoring-display.service.js'

export default class FlowTestRecord extends FlowAuthoringCommand<typeof FlowTestRecord> {
  static description = `Test-run a flow against one record, or a subflow with inputs. Runs it for real.

Works the way Flow Designer's Test button does.

THIS RUNS THE FLOW FOR REAL: its actions change records, send notifications and call integrations. Use a
scratch record. The flow does not have to be published. --wait follows the run until it ends or --timeout
passes (the run is never cancelled). Exit code 1 when the test was not accepted or the run did not pass;
with --wait also when the run was not seen to pass (timeout, or its context could not be read, even if the
dispatch reported a pass). The --inputs are sent but not printed or returned: an output equal to an input
value, and any input string appearing verbatim in an output, output name or error text, is shown as
"[hidden: --inputs value]" (strings under 4 characters only where a whole text equals one). A value the
instance re-encodes or splits is not recognised.
Needs write and execute: --read-only and --deny-execute refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --record 0123456789abcdef0123456789abcdef --wait --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --inputs \'{"ticket_number":"INC0010001"}\' --wait --json --auth dev',
  ]
  static flags = {
    flow: flowFlag,
    inputs: Flags.string({char: 'i', description: 'Subflow inputs as a JSON object, or @file.', exclusive: ['record']}),
    'payload-shape': Flags.option({default: 'full' as const, description: 'Body of the test request (full: as Flow Designer sends it).',
      options: ['full', 'core'] as const})(),
    record: Flags.string({char: 'r', description: 'sys_id of the record to run the flow against (in the trigger\'s table).', exclusive: ['inputs']}),
    timeout: Flags.integer({default: 60, description: 'With --wait: seconds to wait for the run to end.', max: 3600, min: 1}),
    wait: Flags.boolean({description: 'Wait for the run to end and report whether it passed.'}),
  }

  /**
   * oclif's parse errors quote argv (a -r/-i conflict message holds the whole --inputs value) and carry the
   * parse input and output, which --json serializes. When --inputs was given, replace any of them with a
   * CLIError of the same exit status that holds none of that.
   */
  public async init(): Promise<void> {
    try {
      await super.init()
    } catch (error) {
      if (this.flags !== undefined || !namesInputs(this.argv)) throw error
      const exit = (error as {oclif?: {exit?: number}}).oclif?.exit ?? 2
      const both = this.argv.some(token => /^(-r|--record)(=|$)/.test(token) || /^-r./.test(token))
      throw new Errors.CLIError(both ? '--record and --inputs cannot be used together: --record tests a flow, --inputs a subflow.'
        : 'The flags could not be parsed. Details are not shown because they would include the --inputs value.', {
        exit, suggestions: ['See nex flow test-record --help.'],
      })
    }
  }

  public async run(): Promise<FlowTestReport> {
    const {flags} = this
    if (flags.record === undefined && flags.inputs === undefined) throw new Errors.CLIError('Pass --record for a flow, or --inputs for a subflow.')
    if (flags.record !== undefined && !SYS_ID.test(flags.record)) throw new Errors.CLIError('--record must be a 32-character sys_id.')
    const common = {flowId: flags.flow, payloadShape: flags['payload-shape'], timeoutSeconds: flags.timeout, wait: flags.wait}
    const tester = new FlowRecordTester(this.instance)
    this.print(['Test-running for real: the flow\'s actions take effect.'])
    const inputs = flags.record === undefined ? await parseInputs(flags.inputs, []) : {}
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
    return report
  }
}

/** Whether argv names --inputs / -i (in any of its spellings), so oclif's parse errors may quote its value. */
function namesInputs(argv: string[]): boolean {
  return argv.some(token => token === '--inputs' || token.startsWith('--inputs=') || token.startsWith('-i'))
}
