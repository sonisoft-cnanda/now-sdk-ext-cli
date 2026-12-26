/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SCRIPT_TYPES, ScriptSync, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { ScriptSyncDisplayService } from '../../services/script-sync-display.service.js'

export class Pull extends AuthenticatedCommand<typeof Pull> {

  static args = {}
static description = 'Reads one record by exact name from the table given by --type and writes its script field to a local file.\n\n' +
    'Types: sys_script_include (script include), sys_script (business rule), sys_ui_script (UI script), sys_ui_action (UI action) and sys_script_client (client script). The file is --output, or <name>.<type>.js in the current directory, which is the ' +
    'name nex script-sync sync expects. An existing file is overwritten without asking.\n\n' +
    'Only the script field is written: no other field of the record. The name must match exactly one record: ' +
    'when several share it (a business rule name used on two tables), no file is written, the candidates are ' +
    'listed, and --sys-id names the one meant. A script that is not found, or a name that is ambiguous, is ' +
    'reported with success false and exit code 1. Nothing is changed on the instance.';
static examples = [
    {
      description: 'Pull a Script Include to auto-generated file name',
      command: '<%= config.bin %> <%= command.id %> --name MyScriptInclude --type sys_script_include',
    },
    {
      description: 'Pull a Business Rule to a specific file',
      command: '<%= config.bin %> <%= command.id %> --name MyBusinessRule --type sys_script --output ./scripts/my-rule.js',
    },
    {
      description: 'Pull a Client Script with JSON output',
      command: '<%= config.bin %> <%= command.id %> --name MyClientScript --type sys_script_client --json',
    },
  ]
static flags = {
    name: Flags.string({
      char: 'n',
      description: 'Exact name of the script record to pull',
      required: true,
    }),
    type: Flags.string({
      char: 't',
      description: 'Script type, the name of its table: sys_script is a business rule',
      required: true,
      options: ['sys_script_include', 'sys_script', 'sys_ui_script', 'sys_ui_action', 'sys_script_client'],
    }),
    output: Flags.string({
      char: 'o',
      description: 'File to write; an existing file is overwritten. Default: <name>.<type>.js in the current directory.',
      required: false,
    }),
    'sys-id': Flags.string({
      description: 'sys_id of the record, when more than one record has the name',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['download script', 'script include', 'business rule', 'client script', 'ui action', 'ui script', 'source code', 'edit locally'],
    output: '{scriptName, scriptType, filePath, direction, success, sysId, message, error, timestamp}',
    seeAlso: ['script-sync push', 'script-sync sync', 'search'],
    useFor: [
      'getting the current source of a script include or business rule into a file',
      'starting to edit a script locally',
      'saving a copy of a script before changing it',
    ],
    useInstead: [
      {command: 'search', for: 'finding which scripts contain some text when you do not know the name'},
      {command: 'query', for: 'other fields of the record, or choosing between records that share a name'},
      {command: 'xml export', for: 'the whole record as unload XML, not only its script'},
      {command: 'behavior details', for: 'the scripts of the rules and policies that act on a table'},
    ],
  }
static summary = 'Download the script of one script record (by name and type) into a local file.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Pull);
    const displayService = new ScriptSyncDisplayService();

    const { name, type, output } = flags;
    let failed = false;

    try {
      this.log(`Pulling script '${name}' (${type}) from instance...`);

      const scriptSync = new ScriptSync(this.instance);
      const filePath = output || ScriptSync.generateFileName(name, type);
      const result = await scriptSync.pullScript({
        scriptName: name,
        scriptType: type,
        filePath,
        ...(flags['sys-id'] ? {sysId: flags['sys-id']} : {}),
      });

      const lines = displayService.formatSyncResult(result, Boolean(flags.json));
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error occurred while pulling script.", error as Error);
      this.error(error as Error);
    }

    // A pull that wrote nothing is a failure: it used to exit 0 with success: false in the output.
    if (failed) this.exit(1);
  }
}
