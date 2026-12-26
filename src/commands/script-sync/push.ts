/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SCRIPT_TYPES, ScriptSync, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { ScriptSyncDisplayService } from '../../services/script-sync-display.service.js'

export class Push extends AuthenticatedCommand<typeof Push> {

  static args = {}
static description = 'Replaces the script field of one existing record with the contents of --file, through the Table API.\n\n' +
    'The record is found by exact name in the table given by --type: sys_script_include (script include), sys_script (business rule), sys_ui_script (UI script), sys_ui_action (UI action) and sys_script_client (client script). The name must match exactly one ' +
    'record: when several share it (a business rule name used on two tables), nothing is changed, the ' +
    'candidates are listed, and --sys-id names the one meant. A record that does not exist is not created. The whole script is replaced, with no ' +
    'comparison against what is on the instance: a change made there since you pulled is lost.\n\n' +
    'There is no update set or scope flag: the change is captured as any Table API write is, in your current ' +
    'update set, so check nex update-set current first. For a change in a named application and update set ' +
    'with the capture verified, use nex metadata update. A pushed script runs on the instance, so this needs ' +
    'execute as well as write: --read-only, --deny-write and --deny-execute each refuse it. A script that is ' +
    'not found, a name that is ambiguous, or an update the instance rejects is reported with success false and exit code 1.';
static examples = [
    {
      description: 'Push a Script Include from a local file',
      command: '<%= config.bin %> <%= command.id %> --name MyScriptInclude --type sys_script_include --file ./scripts/MyScriptInclude.js',
    },
    {
      description: 'Push a Business Rule',
      command: '<%= config.bin %> <%= command.id %> --name MyBusinessRule --type sys_script --file ./scripts/my-rule.js',
    },
    {
      description: 'Push a UI Script with JSON output',
      command: '<%= config.bin %> <%= command.id %> --name MyUIScript --type sys_ui_script --file ./scripts/ui-script.js --json',
    },
  ]
static flags = {
    name: Flags.string({
      char: 'n',
      description: 'Exact name of the existing script record to update',
      required: true,
    }),
    type: Flags.string({
      char: 't',
      description: 'Script type, the name of its table: sys_script is a business rule',
      required: true,
      options: ['sys_script_include', 'sys_script', 'sys_ui_script', 'sys_ui_action', 'sys_script_client'],
    }),
    file: Flags.string({
      char: 'f',
      description: 'Local file whose contents become the script field of the record',
      required: true,
    }),
    'sys-id': Flags.string({
      description: 'sys_id of the record, when more than one record has the name',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['upload script', 'deploy script', 'script include', 'business rule', 'client script', 'ui action', 'ui script', 'save script'],
    output: '{scriptName, scriptType, filePath, direction, success, sysId, message, error, timestamp}',
    seeAlso: ['script-sync pull', 'script-sync sync', 'update-set current', 'metadata update'],
    useFor: [
      'putting a locally edited script back on the instance',
      'updating a script include or business rule from a file',
    ],
    useInstead: [
      {command: 'metadata update', for: 'a script change in a named application and update set, with the capture verified; this verifies neither'},
      {command: 'metadata insert', for: 'a script record that does not exist yet; this only updates'},
      {command: 'exec', for: 'running a script file once on the instance instead of saving it to a record'},
      {command: 'script-sync sync', for: 'pushing every script file in a directory'},
    ],
  }
static summary = 'Upload a local file as the script of one existing script record, by name and type.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Push);
    const displayService = new ScriptSyncDisplayService();

    const { name, type, file } = flags;
    let failed = false;

    try {
      this.log(`Pushing script '${name}' (${type}) to instance...`);

      const scriptSync = new ScriptSync(this.instance);
      const result = await scriptSync.pushScript({
        scriptName: name,
        scriptType: type,
        filePath: file,
        ...(flags['sys-id'] ? {sysId: flags['sys-id']} : {}),
      });

      const lines = displayService.formatSyncResult(result, Boolean(flags.json));
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error occurred while pushing script.", error as Error);
      this.error(error as Error);
    }

    // A push that did not happen is a failure: it used to exit 0 with success: false in the output.
    if (failed) this.exit(1);
  }
}
