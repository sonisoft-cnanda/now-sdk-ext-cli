/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SCRIPT_TYPES, ScriptSync, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { ScriptSyncDisplayService } from '../../services/script-sync-display.service.js'

export class Sync extends AuthenticatedCommand<typeof Sync> {

  static args = {}
static description = 'Pushes each file in --directory named <name>.<type>.js to the record of that name and type. It never pulls.\n\n' +
    'Despite the name it is one-way, from this machine to the instance: each matching file replaces the script ' +
    'field of its record, as nex script-sync push does, with no comparison against the instance. <type> is one ' +
    'of sys_script_include, sys_script, sys_ui_script, sys_ui_action and sys_script_client; --types limits the ' +
    'run to some of them. Files with any other name are skipped without a message, subdirectories are not ' +
    'read, and records are never created.\n\n' +
    'The result counts the files pushed and failed and lists each; text output marks each file as pushed or ' +
    'failed, and the reason for a failure is in --json. A file whose record is not found counts as failed, and ' +
    'the command still exits 0. A directory that cannot be read is reported as 0 files, also with exit code 0. ' +
    'It needs write and execute: --read-only, --deny-write and --deny-execute each refuse the run before any ' +
    'file is sent.';
static examples = [
    {
      description: 'Push all script files in a directory',
      command: '<%= config.bin %> <%= command.id %> --directory ./scripts',
    },
    {
      description: 'Push only Script Includes and Business Rules',
      command: '<%= config.bin %> <%= command.id %> --directory ./scripts --types sys_script_include --types sys_script',
    },
    {
      description: 'Push with JSON output for CI/CD',
      command: '<%= config.bin %> <%= command.id %> --directory ./scripts --json',
    },
  ]
static flags = {
    directory: Flags.string({
      char: 'd',
      description: 'Directory whose <name>.<type>.js files are pushed. Subdirectories are not read.',
      required: true,
    }),
    types: Flags.string({
      char: 't',
      description: 'Only push files of this script type. Repeatable. Default: all five types.',
      required: false,
      multiple: true,
      options: ['sys_script_include', 'sys_script', 'sys_ui_script', 'sys_ui_action', 'sys_script_client'],
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['deploy scripts', 'upload directory', 'push all', 'script include', 'business rule', 'client script', 'bulk script update'],
    output: '{directory, scriptTypes[], totalFiles, synced, failed, scripts[{scriptName, scriptType, filePath, direction, success, sysId, message, error, timestamp}], timestamp}',
    seeAlso: ['script-sync push', 'script-sync pull', 'update-set current'],
    useFor: [
      'pushing a directory of edited scripts to the instance in one run',
      'deploying script files from a repository checkout',
    ],
    useInstead: [
      {command: 'script-sync pull', for: 'getting scripts from the instance; sync only pushes'},
      {command: 'script-sync push', for: 'one file, or a file whose name is not <name>.<type>.js'},
      {command: 'metadata update', for: 'a script change in a named update set with the capture verified'},
    ],
  }
static summary = 'Push every <name>.<type>.js file in a directory to its script record. One way only.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Sync);
    const displayService = new ScriptSyncDisplayService();

    const { directory, types } = flags;

    try {
      this.log(`Synchronizing scripts in '${directory}' with instance...`);

      if (types && types.length > 0) {
        this.log(`Filtering by types: ${types.join(', ')}`);
      }

      const scriptSync = new ScriptSync(this.instance);
      const result = await scriptSync.syncAllScripts({
        directory,
        scriptTypes: types,
      });

      const lines = displayService.formatSyncAllResult(result, Boolean(flags.json));
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }
    } catch (error) {
      this._logger.error("Error occurred while synchronizing scripts.", error as Error);
      this.error(error as Error);
    }
  }
}
