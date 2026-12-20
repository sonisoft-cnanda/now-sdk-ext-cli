/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { SchemaDiscovery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { tableHints, writeHints } from '../../common/hints.js'
import { tableArg } from '../../common/table-arg.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class QueryColumns extends AuthenticatedCommand<typeof QueryColumns> {

  static args = {table: tableArg}
static description = 'Makes the same request as nex schema and prints the same columns: name, label, type, maximum length, mandatory ' +
    'and read-only. What it adds is --search, which keeps the columns whose name or label contains the text, ' +
    'ignoring case. Without --search, prefer nex schema: it also names the parent table.\n\n' +
    'Only the columns defined on the table itself are listed, up to 500. Columns inherited from a parent table are ' +
    'not included: an incident inherits number, state, priority and short_description from task, so list task for ' +
    'those. --search filters that same list, so it cannot find an inherited column either.\n\n' +
    '--json adds the reference table and default value of each column.';
static examples = [
    {
      description: 'Search for date-related columns',
      command: '<%= config.bin %> <%= command.id %> --table incident --search "date"',
    },
    {
      description: 'List all columns on the incident table',
      command: '<%= config.bin %> <%= command.id %> --table incident',
    },
    {
      description: 'List columns as JSON',
      command: '<%= config.bin %> <%= command.id %> --table incident --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name. Also accepted as the first argument: nex query columns incident',
      required: true,
    }),
    'search': Flags.string({
      char: 's',
      description: 'Keep only columns whose name or label contains this text (case-insensitive)',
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
    keywords: ['columns', 'fields', 'dictionary', 'find a column', 'search columns'],
    output: '{table, count, search, fields[{name, label, internalType, maxLength, mandatory, readOnly, referenceTable, defaultValue}]}',
    seeAlso: ['schema', 'schema field'],
    useFor: [
      'finding a column when you know part of its name or label',
      'checking whether a table has a column for something (a date, an email, an owner)',
    ],
    useInstead: [
      {command: 'schema', for: 'all columns of a table: the preferred command, and it names the parent table that holds the inherited columns'},
      {command: 'schema field', for: 'one column in depth, with its choice values'},
      {command: 'query', for: 'the records in the table'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Search a table\'s columns by name or label. For the full list, prefer nex schema.'

  async run(): Promise<void> {
    const { flags } = await this.parse(QueryColumns);
    const displayService = new QueryDisplayService();

    try {
      const schemaDiscovery = new SchemaDiscovery(this.instance);

      this.log(`Listing columns for table: ${flags.table}`);

      const schema = await schemaDiscovery.discoverTableSchema(flags.table, {});

      if (!schema || !schema.fields) {
        this.error(`Failed to retrieve columns for table: ${flags.table}`);
        return;
      }

      let {fields} = schema;

      // Apply search filter if provided
      if (flags.search) {
        const searchLower = flags.search.toLowerCase();
        fields = fields.filter((f: any) =>
          (f.name || '').toLowerCase().includes(searchLower) ||
          (f.label || '').toLowerCase().includes(searchLower)
        );
      }

      const lines = displayService.formatColumnsResults(fields, flags.table, flags.search, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      writeHints([...tableHints('columns', flags.table, {parent: (schema as {superClass?: string}).superClass})]);

    } catch (error) {
      this._logger.error("Error occurred when listing table columns.", error as Error);
      this.error(error as Error);
    }
  }
}
