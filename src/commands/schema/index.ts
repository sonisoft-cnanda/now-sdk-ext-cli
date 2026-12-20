/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SchemaDiscovery, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { tableHints, writeHints } from '../../common/hints.js'
import { tableArg } from '../../common/table-arg.js'
import { SchemaDisplayService } from '../../services/schema-display.service.js'

export class Schema extends AuthenticatedCommand<typeof Schema> {

  static args = {table: tableArg}
static description = 'Lists the columns defined on the table itself, up to 500. Columns inherited from a parent table are not included: ' +
    'the output names the parent as Super Class, and running the command on that table lists them. An incident ' +
    'inherits number, state, priority and short_description from task.\n\n' +
    'The optional sections appear in --json output only; the text table shows the columns:\n' +
    '  --include-choices         choice values of each choice column\n' +
    '  --include-relationships   reference columns and the tables they point to\n' +
    '  --include-ui-policies     UI policies on the table (name and active)\n' +
    '  --include-business-rules  business rules on the table (name, when, active)\n\n' +
    'For rules and policies with their conditions, scripts and inherited ones, use nex behavior.';
static examples = [
    {
      description: 'Discover incident table schema',
      command: '<%= config.bin %> <%= command.id %> --table incident',
    },
    {
      description: 'Include choices and relationships',
      command: '<%= config.bin %> <%= command.id %> --table incident --include-choices --include-relationships',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name. Also accepted as the first argument: nex schema incident',
      required: true,
    }),
    'include-choices': Flags.boolean({
      description: 'Include field choices in the schema output',
      required: false,
      default: false,
    }),
    'include-relationships': Flags.boolean({
      description: 'Include table relationships in the schema output',
      required: false,
      default: false,
    }),
    'include-ui-policies': Flags.boolean({
      description: 'Include UI policies in the schema output',
      required: false,
      default: false,
    }),
    'include-business-rules': Flags.boolean({
      description: 'Include business rules in the schema output',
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
    effect: 'read',
    keywords: ['columns', 'fields', 'dictionary', 'describe', 'structure', 'data types'],
    output: '{table, label, superClass, fields[{name, label, internalType, maxLength, mandatory, readOnly, referenceTable, defaultValue}]}',
    seeAlso: ['schema field', 'query columns', 'metadata column add'],
    useFor: [
      'what columns (fields) a table has, and their data types',
      'checking a column name or type before writing a query or a script',
      'what table a reference column points to',
    ],
    useInstead: [
      {command: 'table', for: 'everything about a table in one call: inherited columns too, and its rules, policies, access controls and form'},
      {command: 'schema field', for: 'one column in depth, with its choice values'},
      {command: 'behavior', for: 'business rules, client scripts, policies and flows on the table'},
      {command: 'query', for: 'the records in the table'},
      {command: 'query', for: 'finding a table by its label: --table sys_db_object --query "labelLIKE<text>" --fields name,label,super_class.name'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Show the columns (fields) defined on a table: name, type, length, mandatory, read-only.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Schema);
    const displayService = new SchemaDisplayService();

    try {
      const schemaDiscovery = new SchemaDiscovery(this.instance);

      this.log(`Discovering schema for table: ${flags.table}`);

      const options = {
        // Core's option names. These two were passed as includeChoices and includeUiPolicies, which core does not
        // read, so --include-choices and --include-ui-policies did nothing.
        includeChoiceTables: flags['include-choices'],
        includeRelationships: flags['include-relationships'],
        includeUIPolicies: flags['include-ui-policies'],
        includeBusinessRules: flags['include-business-rules'],
      };

      const schema = await schemaDiscovery.discoverTableSchema(flags.table, options);

      if (!schema) {
        this.error(`Failed to discover schema for table: ${flags.table}`);
        return;
      }

      const lines = displayService.formatTableSchema(schema, (flags.json ?? false) ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      writeHints([...tableHints('columns', flags.table, {parent: (schema as {superClass?: string}).superClass})]);

    } catch (error) {
      this._logger.error("Error occurred when discovering table schema.", error as Error);
      this.error(error as Error);
    }
  }
}
