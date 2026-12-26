/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { flowRunHints, writeHints } from '../../common/hints.js'
import { jsonObjectFlag } from '../../common/json-flag.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowAction extends AuthenticatedCommand<typeof FlowAction> {

  static args = {}
  static description = 'Runs the action through sn_fd.FlowAPI in a background script and returns whether it succeeded, the ' +
    'context id of the run, its outputs and the debug output of the runner. --mode foreground (the default) ' +
    'waits for the action; background starts it and returns.\n\n' +
    'The run is real: records it creates or changes are kept. A run that fails is reported with success false ' +
    'and an error message, and the command exits 1, with the result still printed, in text and --json ' +
    'mode alike. With --mode background the result, and so the exit code, says only whether the run ' +
    'was started. --quick skips the execution detail records, so no context id is returned. Output values are returned as strings.'
  static examples = [
    {
      description: 'Run an action',
      command: '<%= config.bin %> <%= command.id %> --name global.create_record --inputs \'{"table":"incident","values":{"short_description":"Test"}}\'',
    },
  ]
  static flags = {
    'name': Flags.string({
      char: 'n',
      description: 'Scoped name of the action (e.g. global.create_record)',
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
      description: 'Scope the background script runs in (default: global)',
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
    keywords: ['execute action', 'flow designer', 'action designer', 'FlowAPI'],
    output: '{success, flowObjectName, flowObjectType, contextId, executionDate, outputs, debugOutput, errorMessage, rawScriptResult}',
    seeAlso: ['flow outputs', 'flow error', 'flow definition'],
    useFor: [
      'running one action on its own with given inputs',
      'checking what an action returns before using it in a flow',
    ],
    useInstead: [
      {command: 'flow run', for: 'a whole flow'},
      {command: 'flow subflow', for: 'a subflow'},
      {command: 'flow definition', for: 'the steps, inputs and outputs of an action, without running it (--type action)'},
      {command: 'exec', for: 'server-side script that is not packaged as an action'},
      {command: 'flow action-type create', for: 'defining a custom action; this runs one that exists'},
      {command: 'flow action-type show', for: 'the script and steps of a custom action, as a document to edit'},
      {command: 'flow action-type test', for: 'testing an action that is not activated yet, by sys_id'},
    ],
  }
static summary = 'Run a Flow Designer action by its scoped name and return its outputs.'

  /** Before the credential is looked for: --inputs that is not a JSON object is a mistake in the command line. */
  protected checkInput(): void {
    this.readInputs();
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowAction);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      const inputs = this.readInputs();

      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Executing action: ${flags.name} (${flags.mode})`);

      const result = await flowManager.executeAction({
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
      this._logger.error("Error executing action.", error as Error);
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
