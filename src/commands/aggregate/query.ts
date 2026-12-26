/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { AggregateQuery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { tableArg } from '../../common/table-arg.js'
import { AggregateDisplayService } from '../../services/aggregate-display.service.js'

export class AggregateQueryCmd extends AuthenticatedCommand<typeof AggregateQueryCmd> {

  static args = {table: tableArg}
static description = 'Returns one set of statistics over the records matching --query (the whole table when omitted). Only what is ' +
    'asked for is computed: name fields with --avg, --min, --max and --sum, and add --count for the number of ' +
    'records. Each of those four flags takes several fields, repeated or separated by commas.\n\n' +
    'Nothing is grouped here: nex aggregate group returns the same statistics per value of a field.\n\n' +
    '--json returns {table, stats}, where stats is the object the instance returned (Stats API), unchanged.';
static examples = [
    {
      description: 'Get average reassignment count for incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident --avg reassignment_count',
    },
    {
      description: 'Get min, max, and average for active incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true" --avg reassignment_count --min reassignment_count --max reassignment_count --count',
    },
    {
      description: 'Get sum as JSON',
      command: '<%= config.bin %> <%= command.id %> --table incident --sum reassignment_count --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'ServiceNow table name to aggregate. Also accepted as the first argument',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query string to filter records. Omitted: every record in the table',
      required: false,
    }),
    'count': Flags.boolean({
      char: 'c',
      description: 'Include record count in the result',
      required: false,
      default: false,
    }),
    'avg': Flags.string({
      description: 'Comma-separated field names to compute AVG on',
      required: false,
      multiple: true,
    }),
    'min': Flags.string({
      description: 'Comma-separated field names to compute MIN on',
      required: false,
      multiple: true,
    }),
    'max': Flags.string({
      description: 'Comma-separated field names to compute MAX on',
      required: false,
      multiple: true,
    }),
    'sum': Flags.string({
      description: 'Comma-separated field names to compute SUM on',
      required: false,
      multiple: true,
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
    keywords: ['average', 'sum', 'minimum', 'maximum', 'statistics', 'stats', 'total of a field'],
    output: '{table, stats}',
    seeAlso: ['aggregate count', 'aggregate group'],
    useFor: [
      'the average, minimum, maximum or sum of a field',
      'one set of statistics over the records matching a query',
    ],
    useInstead: [
      {command: 'aggregate count', for: 'only the number of matching records'},
      {command: 'aggregate group', for: 'statistics per group (per priority, per assignment group)'},
      {command: 'query', for: 'the records themselves'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Compute the average, minimum, maximum or sum of fields over records matching a query.'

  async run(): Promise<void> {
    const { flags } = await this.parse(AggregateQueryCmd);
    const displayService = new AggregateDisplayService();

    try {
      const aggregateQuery = new AggregateQuery(this.instance);

      this.log(`Running aggregate query on table: ${flags.table}`);

      const result = await aggregateQuery.aggregate({
        table: flags.table,
        query: flags.query,
        count: flags.count,
        avgFields: flags.avg,
        minFields: flags.min,
        maxFields: flags.max,
        sumFields: flags.sum,
      });

      const lines = displayService.formatAggregateResult(result.stats, flags.table, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when running aggregate query.", error as Error);
      this.error(error as Error);
    }
  }
}
