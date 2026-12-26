/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { EffectiveSchema } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { toSchemaDocument } from '../../common/effective-schema.js'
import { tableHints, writeHints } from '../../common/hints.js'
import { tableArg } from '../../common/table-arg.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class QueryColumns extends AuthenticatedCommand<typeof QueryColumns> {

  static args = {table: tableArg}
// nex schema --search does the same and is the command the help names. This one still works, and says so.
static deprecationOptions = {to: 'schema --search'}
static description = 'Deprecated: use nex schema <table> --search <text>, which does the same and also shows which table defines ' +
    'each column.\n\n' +
    'Prints the columns of a table: name, label, type, maximum length, mandatory and read-only. --search keeps the ' +
    'columns whose name or label contains the text, ignoring case.\n\n' +
    'Inherited columns are included: an incident lists number, state, priority and short_description from task, ' +
    'and --search finds them.\n\n' +
    '--json adds, for each column, the table that defines it, its reference table, default and choices.';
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
    output: '{table, count, search, fields[{name, label, internalType, maxLength, mandatory, readOnly, definedOn, inherited, referenceTable, defaultValue, choices}]}',
    seeAlso: ['schema', 'schema field'],
    useFor: [
      'finding a column when you know part of its name or label',
      'checking whether a table has a column for something (a date, an email, an owner)',
    ],
    useInstead: [
      {command: 'schema', for: 'all columns of a table: the preferred command, and its table shows where each column is defined'},
      {command: 'schema field', for: 'one column in depth, with its choice values'},
      {command: 'query', for: 'the records in the table'},
    ],
  }
static hidden = true
static positionalFlags = {table: true}
  static state = 'deprecated'
static summary = 'Search a table\'s columns by name or label. For the full list, prefer nex schema.'

  async run(): Promise<void> {
    const { flags } = await this.parse(QueryColumns);
    const displayService = new QueryDisplayService();

    try {
      this.log(`Listing columns for table: ${flags.table}`);

      const schema = toSchemaDocument(await new EffectiveSchema(this.instance).read(flags.table));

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

      writeHints([...tableHints('columns', flags.table)]);

    } catch (error) {
      this._logger.error("Error occurred when listing table columns.", error as Error);
      this.error(error as Error);
    }
  }
}
