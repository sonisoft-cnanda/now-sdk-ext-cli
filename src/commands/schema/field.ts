/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Flags} from '@oclif/core'
import { Logger, NowStringUtil, SchemaDiscovery, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { fieldArg, tableArg } from '../../common/table-arg.js'
import { SchemaDisplayService } from '../../services/schema-display.service.js'

export class Field extends AuthenticatedCommand<typeof Field> {

  static args = {table: tableArg, field: fieldArg}
static description = 'Returns the dictionary entry of one column: label, type, maximum length, mandatory, read-only, the table a ' +
    'reference points to, and its comments and help text. Choice values (label and value) follow when the column has any.\n\n' +
    'The column must be defined on the named table. For an inherited column, name the table that defines it: ' +
    'state and priority on an incident are defined on task.\n\n' +
    'Choices are read for the named table only, in every language, unordered, up to 500, and inactive ones are not ' +
    'marked. A list that a child table has of its own for an inherited column is not reachable here: read it with ' +
    'nex metadata choice get, which also returns one language in list order.\n\n' +
    'Text output leaves out the reference table, comments and help text; --json has them.';
static examples = [
    {
      description: 'Explain the category field on the incident table',
      command: '<%= config.bin %> <%= command.id %> --table incident --field category',
    },
    {
      description: 'Explain the priority field, which incident inherits from task, as JSON',
      command: '<%= config.bin %> <%= command.id %> --table task --field priority --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table that defines the column (for an inherited column, the parent table). Also accepted as the first argument',
      required: true,
    }),
    'field': Flags.string({
      char: 'f',
      description: 'Column name to explain. Also accepted as the second argument: nex schema field task state',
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
    keywords: ['column', 'field', 'dictionary', 'choices', 'choice values', 'dropdown values', 'data type'],
    output: '{field, table, label, type, maxLength, mandatory, readOnly, referenceTable, comments, help, choices[{label, value}]}',
    seeAlso: ['schema', 'metadata choice get'],
    useFor: [
      'the type, length, mandatory and read-only settings of one column',
      'the choice values a column accepts',
      'what table a reference column points to',
    ],
    useInstead: [
      {command: 'schema', for: 'every column of a table at once'},
      {command: 'metadata choice get', for: 'a choice list in order, in one language, with inactive choices marked; it also finds inherited columns'},
      {command: 'query', for: 'the values that records hold in the column'},
    ],
  }
  static positionalFlags = {table: true, field: true}
static summary = 'Show one column of a table: type, length, mandatory, read-only and its choice values.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Field);
    const displayService = new SchemaDisplayService();

    try {
      const schemaDiscovery = new SchemaDiscovery(this.instance);

      this.log(`Explaining field "${flags.field}" on table "${flags.table}"`);

      const fieldInfo = await schemaDiscovery.explainField(flags.table, flags.field);

      if (!fieldInfo) {
        this.error(`Failed to explain field "${flags.field}" on table "${flags.table}"`);
        return;
      }

      const lines = displayService.formatFieldExplanation(fieldInfo, (flags.json ?? false) ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when explaining field.", error as Error);
      this.error(error as Error);
    }
  }
}
