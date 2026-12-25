/* eslint-disable perfectionist/sort-objects */

import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { flowDraftHints, writeHints } from '../../common/hints.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowCopy extends AuthenticatedCommand<typeof FlowCopy> {

  static args = {}
  static description = 'Creates a copy of the flow, named --name, in the application whose sys_id is --target-scope, and returns ' +
    'the sys_id of the new flow. The copy is a draft: it is not published. The source flow is not changed; ' +
    '--source-flow-id takes its sys_id or scoped name.\n\n' +
    'Copy a flow before changing one that ships with the platform or belongs to another application, and work ' +
    'on the copy: nex flow test runs the draft, and nex flow debug run stops it at a step. --target-scope is ' +
    'a scope sys_id, which nex scope --list shows. A copy that fails is reported with success false, and the ' +
    'command exits 1, with the result still printed. Whether the copy was captured in an update set is not ' +
    'checked.'
  static examples = [
    {
      description: 'Copy an OOB flow into your app scope',
      command: '<%= config.bin %> <%= command.id %> --source-flow-id e89e3ade731310108ef62d2b04f6a744 --name "Copy of Change - Standard" --target-scope 4a5a6115402946939ee48e3fe80f60f8',
    },
    {
      description: 'Copy by scoped name',
      command: '<%= config.bin %> <%= command.id %> -s global.change__standard -n "My Custom Change Flow" -t 4a5a6115402946939ee48e3fe80f60f8',
    },
    {
      description: 'Copy with JSON output for scripting',
      command: '<%= config.bin %> <%= command.id %> -s e89e3ade731310108ef62d2b04f6a744 -n "Copy" -t 4a5a6115402946939ee48e3fe80f60f8 --json',
    },
  ]
  static flags = {
    'source-flow-id': Flags.string({
      char: 's',
      description: 'Source flow sys_id or scoped name (e.g. global.change__standard)',
      required: true,
    }),
    'name': Flags.string({
      char: 'n',
      description: 'Display name for the new copied flow',
      required: true,
    }),
    'target-scope': Flags.string({
      char: 't',
      description: 'sys_id of the target application scope (nex scope --list shows them)',
      required: true,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['duplicate flow', 'clone flow', 'customise flow', 'out of the box flow', 'draft'],
    output: '{success, newFlowSysId, errorCode, errorMessage, rawResponse}',
    seeAlso: ['flow definition', 'flow test', 'flow debug run', 'scope'],
    useFor: [
      'a copy of a shipped flow to customise instead of changing the original',
      'a scratch copy of a flow to test or debug',
    ],
    useInstead: [
      {command: 'flow definition', for: 'reading a flow without creating anything'},
      {command: 'flow test', for: 'running a flow as it is, with no copy'},
      {command: 'scope', for: 'finding the sys_id of the target application (--list)'},
      {command: 'flow copy-verified', for: 'a copy that must be complete and captured in your update set; this makes one call and checks neither'},
      {command: 'flow create', for: 'a flow from a JSON file, or a copy on another instance (from nex flow export)'},
      {command: 'flow update', for: 'changing the flow itself'},
      {command: 'flow publish', for: 'making the copy live; the copy is a draft'},
    ],
  }
  static summary = 'Copy a flow into another application as an unpublished draft with a new name.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowCopy);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      // No scope in constructor — copyFlow uses ProcessFlow REST API directly
      const flowManager = new FlowManager(this.instance);

      this.log(`Copying flow: ${flags['source-flow-id']} → "${flags.name}" in scope ${flags['target-scope']}`);

      const result = await flowManager.copyFlow({
        sourceFlowId: flags['source-flow-id'],
        name: flags.name,
        targetScope: flags['target-scope'],
      });

      const lines = displayService.formatCopyResult(result, flags.json);
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }

      if (result.success) writeHints(flowDraftHints(result.newFlowSysId, {connection: `${flags.auth ? ` --auth ${flags.auth}` : ''}${flags['cred-store'] ? ' --cred-store' : ''}`, type: 'flow'}));

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error copying flow.", error as Error);
      this.error(error as Error);
    }

    // A copy that was not made is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }
}
