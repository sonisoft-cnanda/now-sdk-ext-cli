/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { flowRunHints, writeHints } from '../../common/hints.js'
import { jsonObjectFlag } from '../../common/json-flag.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowRun extends AuthenticatedCommand<typeof FlowRun> {

  static args = {}
  static description = 'Runs the flow through sn_fd.FlowAPI in a background script and returns whether it succeeded, the context ' +
    'id of the run, its outputs and the debug output of the runner. The flow must be published: nex flow test ' +
    'runs one that is not. --mode foreground (the default) waits for the flow; background starts it and ' +
    'returns, and the context id is what nex flow status and nex flow details take to read the outcome later.\n\n' +
    'The run is real: records it creates or changes are kept. A run that fails is reported with success false ' +
    'and an error message, and the command exits 1, with the result still printed, in text and --json ' +
    'mode alike. With --mode background the result, and so the exit code, says only whether the run ' +
    'was started. --quick skips the execution detail records, so no context id is returned. Output values are returned as strings. --json also carries ' +
    'rawScriptResult, the whole result of the background script.'
  static examples = [
    {
      description: 'Run a flow in foreground mode',
      command: '<%= config.bin %> <%= command.id %> --name global.my_flow',
    },
    {
      description: 'Run with inputs',
      command: '<%= config.bin %> <%= command.id %> --name global.my_flow --inputs \'{"record_sys_id":"abc123"}\'',
    },
    {
      description: 'Run in background mode',
      command: '<%= config.bin %> <%= command.id %> --name global.my_flow --mode background',
    },
  ]
  static flags = {
    'name': Flags.string({
      char: 'n',
      description: 'Scoped name of the flow (e.g. global.my_flow)',
      required: true,
    }),
    'inputs': Flags.string({
      char: 'i',
      description: 'JSON object of input name-value pairs',
      required: false,
    }),
    'mode': Flags.string({
      char: 'm',
      description: 'Execution mode: foreground waits for the run, background starts it and returns',
      required: false,
      default: 'foreground',
      options: ['foreground', 'background'],
    }),
    'scope': Flags.string({
      description: 'Scope the background script runs in, e.g. x_myapp (default: global)',
      required: false,
    }),
    'quick': Flags.boolean({
      description: 'Skip the execution detail records, so no context id is returned',
      required: false,
      default: false,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['execute flow', 'trigger flow', 'flow designer', 'workflow studio', 'FlowAPI'],
    output: '{success, flowObjectName, flowObjectType, contextId, executionDate, outputs, debugOutput, errorMessage, rawScriptResult}',
    seeAlso: ['flow status', 'flow details', 'flow outputs', 'flow error'],
    useFor: [
      'running a published flow with given inputs',
      'starting a flow in the background and getting its context id',
    ],
    useInstead: [
      {command: 'flow test', for: 'a flow that is not published, or one that needs its trigger record supplied'},
      {command: 'flow subflow', for: 'a subflow'},
      {command: 'flow action', for: 'a single action'},
      {command: 'flow debug run', for: "stopping at a step to see each step's data"},
      {command: 'flow definition', for: 'what a flow is made of, without running it'},
      {command: 'flow test-record', for: 'trying a flow against one record, published or not, and being told whether it passed'},
      {command: 'flow publish', for: 'publishing a draft first; this refuses an unpublished flow'},
    ],
  }
static summary = 'Run a published flow by its scoped name and return its context id and outputs.'

  /** Before the credential is looked for: --inputs that is not a JSON object is a mistake in the command line. */
  protected checkInput(): void {
    this.readInputs();
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowRun);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      const inputs = this.readInputs();

      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Executing flow: ${flags.name} (${flags.mode})`);

      const result = await flowManager.executeFlow({
        scopedName: flags.name,
        inputs,
        mode: flags.mode as any,
        quick: flags.quick,
      });

      const lines = displayService.formatExecutionResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      writeHints([...flowRunHints((result as {contextId?: unknown}).contextId, 'nex', {failed: !result.success})]);

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error executing flow.", error as Error);
      this.error(error as Error);
    }

    // A run that failed is a failure of the command: it used to exit 0 with success: false in the output.
    if (failed) this.exit(1);
  }

  private readInputs(): Record<string, unknown> | undefined {
    const text = this.flags.inputs as string | undefined;
    return text ? jsonObjectFlag('inputs', text, '{"name":"value"}') : undefined;
  }
}
