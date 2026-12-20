/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { AggregateQuery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { tableArg } from '../../common/table-arg.js'
import { AggregateDisplayService } from '../../services/aggregate-display.service.js'

export class AggregateCount extends AuthenticatedCommand<typeof AggregateCount> {

  static args = {table: tableArg}
static description = 'Returns one number: how many records match --query, or how many the table holds when --query is omitted. ' +
    'The instance does the counting (Stats API), so the number is complete where nex query stops at its --limit.\n\n' +
    'Text output is a short block with a Count line. --json returns the count as a number, with the table and the ' +
    'query echoed back.';
static examples = [
    {
      description: 'Count all incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident',
    },
    {
      description: 'Count active critical incidents',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true^priority=1"',
    },
    {
      description: 'Count as JSON',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true" --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'ServiceNow table name to count records in. Also accepted as the first argument',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query string to filter records. Omitted: every record in the table is counted',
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
    keywords: ['how many', 'total', 'number of records', 'size of a table', 'stats'],
    output: '{table, query, count}',
    seeAlso: ['aggregate group', 'aggregate query', 'query'],
    useFor: [
      'how many records match a query',
      'how many records a table holds',
      'the size of a result before a query or a bulk change',
    ],
    useInstead: [
      {command: 'aggregate group', for: 'a count per value of a field (incidents by priority)'},
      {command: 'aggregate query', for: 'the average, minimum, maximum or sum of a field'},
      {command: 'query', for: 'the records themselves'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Count the records in a table that match an encoded query.'

  async run(): Promise<void> {
    const { flags } = await this.parse(AggregateCount);
    const displayService = new AggregateDisplayService();

    try {
      const aggregateQuery = new AggregateQuery(this.instance);

      this.log(`Counting records in table: ${flags.table}`);

      const count = await aggregateQuery.count({
        table: flags.table,
        query: flags.query,
      });

      const lines = displayService.formatCountResult(count, flags.table, flags.query, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when counting records.", error as Error);
      this.error(error as Error);
    }
  }
}
