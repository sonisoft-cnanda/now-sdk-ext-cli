/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SchemaDiscovery, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { SchemaDisplayService } from '../../services/schema-display.service.js'

export class ValidateCatalog extends AuthenticatedCommand<typeof ValidateCatalog> {

  static args = {
  }
static description = 'Reads the variables and catalog UI policies of one catalog item and reports five kinds of problem.\n\n' +
    'Errors: a variable with no name, and a variable name used twice. Warnings: a variable with no question ' +
    'text, a mandatory variable that is inactive, and a catalog UI policy with no short description. The item ' +
    'is valid when there are no errors.\n\n' +
    'The item must exist: a sys_id that matches no catalog item (sc_cat_item) fails with "No catalog item with ' +
    'sys_id <id>." and exit 1, and so does a read that fails, so "valid" is never reported for what could not be ' +
    'read. The variables attached to the item itself (item_option_new with cat_item set to the sys_id) and its ' +
    'catalog_ui_policy records are read in full, up to 10000 of each; beyond that the command fails. Variables ' +
    'that come from a variable set, client scripts, the flow or workflow behind the item and the fields of the ' +
    'item record are not checked. Read the issues with --json: each has severity, component, sys_id, issue and ' +
    'fix. Nothing is changed.';
static examples = [
    {
      description: 'Validate a catalog item by sys_id',
      command: '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef',
    },
    {
      description: 'Validate a catalog item with JSON output',
      command: '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --json',
    },
  ]
static flags = {
    'sys-id': Flags.string({
      char: 's',
      description: 'sys_id of the catalog item to check (32 hexadecimal characters). The item must exist.',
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
    effect: 'read',
    keywords: ['catalog item', 'service catalog', 'variables', 'item_option_new', 'catalog ui policy', 'question text', 'lint'],
    output: '{valid, errors, warnings, issues[{severity, component, sys_id, issue, fix}]}',
    seeAlso: ['schema', 'query'],
    useFor: [
      'checking a catalog item for duplicate or unnamed variables',
      'finding variables with no question text before an item is published',
      'finding catalog UI policies with no short description',
    ],
    useInstead: [
      {command: 'schema', for: 'the columns of a table; this checks one catalog item, not a table schema'},
      {command: 'query', for: 'reading the variables themselves: --table item_option_new --query "cat_item=<sys_id>"'},
      {command: 'behavior', for: 'business rules, client scripts and policies that act on a table'},
    ],
  }
static summary = 'Check a catalog item: unnamed or duplicate variables, missing question text.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(ValidateCatalog);
    const displayService = new SchemaDisplayService();

    try {
      const schemaDiscovery = new SchemaDiscovery(this.instance);

      this.log(`Validating catalog item: ${flags['sys-id']}`);

      const result = await schemaDiscovery.validateCatalogConfiguration(flags['sys-id']);

      if (!result) {
        this.error(`Failed to validate catalog item: ${flags['sys-id']}`);
        return;
      }

      const lines = displayService.formatCatalogValidation(result, (flags.json ?? false) ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when validating catalog configuration.", error as Error);
      this.error(error as Error);
    }
  }
}
