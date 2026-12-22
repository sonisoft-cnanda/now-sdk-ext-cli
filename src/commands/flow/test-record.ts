import {Errors, Flags} from '@oclif/core'
import {FlowRecordTester, type FlowTestOutcome} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, flowFlag, slim, SYS_ID} from '../../common/flow-authoring-command.js'
import {parseInputs} from '../../common/flow-debug-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowTestRecord extends FlowAuthoringCommand<typeof FlowTestRecord> {
  static description = `Test-run a flow against one record, or a subflow with inputs. Runs it for real.

Works the way Flow Designer's Test button does.

THIS RUNS THE FLOW FOR REAL: its actions change records, send notifications and call integrations. Use a
scratch record. The flow does not have to be published. --wait follows the run until it ends or --timeout
passes (the run is never cancelled). Exit code 1 when the test was not accepted or the run did not pass;
with --wait also when the run was not seen to pass (timeout, or its context could not be read). The
--inputs values are sent but never printed or returned.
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

  public async run(): Promise<Omit<FlowTestOutcome, 'inputs'>> {
    const {flags} = this
    if (flags.record === undefined && flags.inputs === undefined) throw new Errors.CLIError('Pass --record for a flow, or --inputs for a subflow.')
    if (flags.record !== undefined && !SYS_ID.test(flags.record)) throw new Errors.CLIError('--record must be a 32-character sys_id.')
    const common = {flowId: flags.flow, payloadShape: flags['payload-shape'], timeoutSeconds: flags.timeout, wait: flags.wait}
    const tester = new FlowRecordTester(this.instance)
    this.print(['Test-running for real: the flow\'s actions take effect.'])
    const result = flags.record === undefined
      ? await tester.testSubflow({...common, inputs: await parseInputs(flags.inputs, [])})
      : await tester.testFlowWithRecord({...common, recordSysId: flags.record})
    this.print(new FlowAuthoringDisplayService().test(result, flags.wait))
    // With --wait the run has to be seen to pass: a timeout or an unreadable context is not a pass.
    if (!result.success || (flags.wait ? result.passed !== true : result.passed === false)) process.exitCode = 1
    return withoutInputs(slim(result, false))
  }
}

/** The outcome without the subflow inputs it echoes: they may hold secrets read from an @file. */
function withoutInputs(outcome: FlowTestOutcome): Omit<FlowTestOutcome, 'inputs'> {
  const rest: Partial<FlowTestOutcome> = {...outcome}
  delete rest.inputs
  return rest as Omit<FlowTestOutcome, 'inputs'>
}
