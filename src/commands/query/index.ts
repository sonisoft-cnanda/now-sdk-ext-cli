/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { TableAPIRequest } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class Query extends AuthenticatedCommand<typeof Query> {

  static args = {}
static description = 'Returns up to --limit records (20 by default) from one table. Without --fields every column is returned. ' +
    'Nothing in the output says whether more records matched: raise --limit, or count with nex aggregate count.\n\n' +
    'Text output is a table of at most six columns, with long values cut and sys_id left out. Use --json, or ' +
    'name the columns with --fields, when you need complete values.\n\n' +
    'Encoded query: field=value, joined with ^ (AND) or ^OR. Operators include !=, >, <, LIKE, STARTSWITH, IN and ' +
    'ISEMPTY. Sort with ^ORDERBYfield or ^ORDERBYDESCfield. --fields accepts dot-walked references such as ' +
    'caller_id.email. --display-value returns labels ("New") in place of stored values ("1").';
static examples = [
    {
      description: 'Query active incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true" --limit 10',
    },
    {
      description: 'Query with specific fields and display values',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "priority=1" --fields "number,short_description,state" --display-value',
    },
    {
      description: 'Find a table by its label, with the table it extends',
      command: '<%= config.bin %> <%= command.id %> --table sys_db_object --query "labelLIKEConfiguration Item" --fields name,label,super_class.name',
    },
    {
      description: 'Query as JSON output',
      command: '<%= config.bin %> <%= command.id %> --table sys_user --query "active=true" --limit 5 --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'ServiceNow table name to query',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query string',
      required: false,
      default: '',
    }),
    'fields': Flags.string({
      char: 'f',
      description: 'Comma-separated list of fields to return',
      required: false,
    }),
    'display-value': Flags.boolean({
      char: 'd',
      description: 'Return display values instead of internal values',
      required: false,
      default: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of records to return',
      required: false,
      default: 20,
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
    keywords: ['records', 'rows', 'table api', 'select', 'list', 'get', 'find'],
    output: '{table, count, records[]}',
    seeAlso: ['aggregate count', 'task find', 'query syslog'],
    useFor: [
      'reading data records from any table by name: incidents, users, CIs',
      'finding records by field values with an encoded query',
    ],
    useInstead: [
      {command: 'schema', for: 'the columns of a table (rather than sys_dictionary)'},
      {command: 'schema field', for: 'the choice values of a column (rather than sys_choice)'},
      {command: 'behavior', for: 'business rules, client scripts and policies on a table (rather than sys_script and its siblings)'},
      {command: 'aggregate count', for: 'how many records match (a query returns 20 by default)'},
      {command: 'task find', for: 'one task by its number, such as INC0010001'},
      {command: 'search', for: 'text inside scripts'},
      {command: 'query syslog', for: 'system log entries'},
    ],
  }
static summary = 'Read records from any table, filtered by an encoded query. The general-purpose reader.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Query);
    const displayService = new QueryDisplayService();

    try {
      const tableAPI = new TableAPIRequest(this.instance);

      this.log(`Querying table: ${flags.table}`);

      const queryParams: Record<string, any> = {
        sysparm_query: flags.query || '',
        sysparm_limit: flags.limit,
        sysparm_display_value: flags['display-value'] ? 'true' : 'false',
      };

      if (flags.fields) {
        queryParams.sysparm_fields = flags.fields;
      }

      const response = await tableAPI.get<{ result: any[] }>(flags.table, queryParams);
      const records = response?.data?.result ?? response?.bodyObject?.result ?? [];

      const lines = displayService.formatTableResults(records, flags.table, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when querying table.", error as Error);
      this.error(error as Error);
    }
  }
}
