/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { AggregateQuery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { schemaReader, validateFields } from '../../common/query-fields.js'
import { tableArg } from '../../common/table-arg.js'
import { malformedResponse } from '../../common/table-result.js'
import { AggregateDisplayService } from '../../services/aggregate-display.service.js'

export class AggregateCount extends AuthenticatedCommand<typeof AggregateCount> {

  static args = {table: tableArg}
static description = 'Returns one number: how many records match --query, or how many the table holds when --query is omitted. ' +
    'The instance does the counting (Stats API), so the number is complete where nex query stops at its --limit.\n\n' +
    'Text output is a short block with a Count line. --json returns the count as a number, with the table and the ' +
    'query echoed back.\n\n' +
    'Before the request, every field named in --query is looked up among the columns of the table, ' +
    'inherited ones included. The instance ignores a condition on a field the table does not have, so an unknown ' +
    'field fails with exit code 1 and names the column it most likely meant; what cannot be checked is reported on ' +
    'stderr. --no-validate skips the check. A response without a count fails with exit code 1; it is never shown as 0.';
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
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of --query against the columns of the table first, and fail on one it does ' +
        'not have. Default on; --no-validate sends the query unchecked',
      required: false,
      default: true,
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

    // The Stats API ignores a condition on a field the table does not have, as the Table API does.
    if (flags.validate) {
      await validateFields(schemaReader(this.instance), {bin: this.config.bin, query: flags.query, table: flags.table});
    }

    try {
      const aggregateQuery = new AggregateQuery(this.instance);

      this.log(`Counting records in table: ${flags.table}`);

      const count = await aggregateQuery.count({
        table: flags.table,
        query: flags.query,
      });

      // Core turns a count it cannot read into NaN; a number that is not a count is a failure, never shown as a count.
      if (!Number.isInteger(count) || count < 0) {
        throw malformedResponse(`Counting ${flags.table} returned no count: the Stats API answered without a whole number in stats.count.`);
      }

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
