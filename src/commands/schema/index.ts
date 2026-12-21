/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Flags} from '@oclif/core'
import { EffectiveSchema, isTableReadError, Logger, NowStringUtil, SchemaDiscovery, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { toSchemaDocument } from '../../common/effective-schema.js'
import { tableHints, writeHints } from '../../common/hints.js'
import { tableArg } from '../../common/table-arg.js'
import { SchemaDisplayService } from '../../services/schema-display.service.js'

export class Schema extends AuthenticatedCommand<typeof Schema> {

  static args = {table: tableArg}
static description = 'Lists every column a record of the table has: the ones the table defines and the ones it inherits from the ' +
    'tables it extends, each with the table that defines it. An incident lists its own columns and then number, ' +
    'state, priority and short_description from task. --own leaves the inherited ones out.\n\n' +
    'A dictionary override on a child table is applied to mandatory, read-only and the default. The text table shows ' +
    'name, label, type, length, mandatory, read-only and the defining table; --json adds the reference table, the ' +
    'default, and each column\'s choices (the values when there are twelve or fewer, a count otherwise).\n\n' +
    'The optional sections appear in --json output only, and cover the named table only:\n' +
    '  --include-choices         choice values of each choice column\n' +
    '  --include-relationships   reference columns and the tables they point to\n' +
    '  --include-ui-policies     UI policies on the table (name and active)\n' +
    '  --include-business-rules  business rules on the table (name, when, active)\n\n' +
    '--search keeps the columns whose name or label contains the text, ignoring case: nex schema incident --search ' +
    'state finds state and incident_state.\n\n' +
    'For rules, policies, access controls and the form as well, in one call, use nex table.';
static examples = [
    {
      description: 'Find a column by part of its name or label, inherited ones included',
      command: '<%= config.bin %> <%= command.id %> incident --search state',
    },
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
    'own': Flags.boolean({
      description: 'Only the columns the table itself defines, leaving out the ones it inherits',
      required: false,
      default: false,
    }),
    'search': Flags.string({
      char: 's',
      description: 'Only the columns whose name or label contains this text, ignoring case',
      required: false,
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
    output: '{table, label, superClass, fields[{name, label, internalType, maxLength, mandatory, readOnly, definedOn, inherited, referenceTable, defaultValue, default, overriddenOn, choices{count, table, values[]}}], counts, status, warnings[]}',
    seeAlso: ['table', 'schema field', 'metadata column add'],
    useFor: [
      'what columns (fields) a table has, and their data types',
      'checking a column name or type before writing a query or a script',
      'finding a column by part of its name or label (--search)',
      'what table a reference column points to',
    ],
    useInstead: [
      {command: 'table', for: 'everything about a table in one call: inherited columns too, and its rules, policies, access controls and form'},
      {command: 'schema field', for: 'one column in depth, with its choice values'},
      {command: 'behavior', for: 'business rules, client scripts, policies and flows on the table'},
      {command: 'query', for: 'the records in the table'},
      {command: 'table', for: 'finding a table\'s name from its label: nex table --search "<text>"'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'List the columns (fields) of a table, inherited ones included, and where each is defined.'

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

      // The columns a record of the table has: its own and the ones it inherits, each with the table that defines
      // it. The older reader returned only the table's own, which for incident left out state, priority and number.
      const effective = await new EffectiveSchema(this.instance).read(flags.table, {ownOnly: flags.own});
      const document = toSchemaDocument(effective);
      const wanted = flags.search?.trim().toLowerCase();
      // --search keeps the columns whose name or label contains the text. It is what nex query columns was for.
      const schema: Record<string, unknown> = wanted
        ? {...document, fields: document.fields.filter(field => field.name.toLowerCase().includes(wanted) || field.label.toLowerCase().includes(wanted)), search: flags.search, totalFields: document.fields.length}
        : {...document};
      // The optional sections still come from the older reader, for the table itself.
      if (Object.values(options).some(Boolean)) {
        const extra = await schemaDiscovery.discoverTableSchema(flags.table, options) as unknown as Record<string, unknown>;
        for (const key of ['choiceTables', 'relationships', 'uiPolicies', 'businessRules']) if (extra?.[key] !== undefined) schema[key] = extra[key];
        // A section the older reader could not read, or cut short: said with the other warnings, so that an
        // empty list is not read as "none".
        if (Array.isArray(extra?.warnings) && extra.warnings.length > 0) {
          schema.warnings = [...(Array.isArray(schema.warnings) ? schema.warnings : []), ...(extra.warnings as string[]).map(message => ({code: 'request_failed', message}))];
        }
      }

      const lines = displayService.formatTableSchema(schema, (flags.json ?? false) ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      writeHints([...tableHints('columns', flags.table)]);

    } catch (error) {
      // A label typed where a name belongs is the usual cause: say how to find the name.
      if (isTableReadError(error) && error.warning.code === 'not_found') {
        this.error(error.warning.message, {
          code: error.warning.code,
          exit: 1,
          suggestions: [`Find a table by its label or part of its name: ${this.config.bin} table --search "<text>"`],
        });
      }

      this._logger.error("Error occurred when discovering table schema.", error as Error);
      this.error(error as Error);
    }
  }
}
