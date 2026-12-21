/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { AggregateQuery } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { fieldList, schemaReader, validateFields } from '../../common/query-fields.js'
import { tableArg } from '../../common/table-arg.js'
import { AggregateDisplayService } from '../../services/aggregate-display.service.js'

export class AggregateGroup extends AuthenticatedCommand<typeof AggregateGroup> {

  static args = {table: tableArg}
static description = 'Returns one group per distinct combination of the --group-by fields among the records matching --query (the ' +
    'whole table when omitted), each with the statistics asked for. Only what is asked for is computed: --count for ' +
    'the number of records in the group, and --avg, --min, --max and --sum on named fields.\n\n' +
    'Group values are stored values (a priority code, a group sys_id) unless --display-value is given, which adds ' +
    'their labels. --having is sent to the instance unchanged. nex applies no ordering and no limit to the groups.\n\n' +
    'Text output prints each group as field=value with its statistics. --json returns {table, groupCount, groups[]}.\n\n' +
    'Before the request, every field named in --query, --group-by, --avg, --min, --max and --sum is looked up among the columns of the table, ' +
    'inherited ones included. The instance ignores a condition on a field the table does not have, so an unknown ' +
    'field fails with exit code 1 and names the column it most likely meant; what cannot be checked is reported on ' +
    'stderr. --no-validate skips the check. --having is not checked.';
static examples = [
    {
      description: 'Count incidents grouped by priority',
      command: '<%= config.bin %> <%= command.id %> --table incident --group-by priority --count',
    },
    {
      description: 'Average reassignment count grouped by priority and assignment group',
      command: '<%= config.bin %> <%= command.id %> --table incident --group-by priority --group-by assignment_group --avg reassignment_count --count --display-value',
    },
    {
      description: 'Groups with HAVING clause',
      command: '<%= config.bin %> <%= command.id %> --table incident --group-by priority --count --having "count>10"',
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
      description: 'ServiceNow encoded query string to filter records before grouping',
      required: false,
    }),
    'group-by': Flags.string({
      char: 'g',
      description: 'Field name to group by; repeat the flag for several fields',
      required: true,
      multiple: true,
    }),
    'count': Flags.boolean({
      char: 'c',
      description: 'Include record count per group',
      required: false,
      default: false,
    }),
    'avg': Flags.string({
      description: 'Comma-separated field names to compute AVG on per group',
      required: false,
      multiple: true,
    }),
    'min': Flags.string({
      description: 'Comma-separated field names to compute MIN on per group',
      required: false,
      multiple: true,
    }),
    'max': Flags.string({
      description: 'Comma-separated field names to compute MAX on per group',
      required: false,
      multiple: true,
    }),
    'sum': Flags.string({
      description: 'Comma-separated field names to compute SUM on per group',
      required: false,
      multiple: true,
    }),
    'having': Flags.string({
      description: 'HAVING clause to filter groups (e.g. "count>10"), sent to the instance unchanged',
      required: false,
    }),
    'display-value': Flags.boolean({
      char: 'd',
      description: 'Return display values (labels) for group-by fields as well as stored values',
      required: false,
      default: false,
    }),
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of --query and of the field flags against the columns of the table first, and ' +
        'fail on one it does not have. Default on; --no-validate sends them unchecked',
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
    keywords: ['group by', 'breakdown', 'distribution', 'count by', 'per category', 'having', 'stats'],
    output: '{table, groupCount, groups[{groupby_fields[{field, value, display_value}], stats}]}',
    seeAlso: ['aggregate count', 'aggregate query'],
    useFor: [
      'how many records there are per value of a field: incidents by priority or by state',
      'an average, minimum, maximum or sum per group',
      'which values a field holds, and how often',
    ],
    useInstead: [
      {command: 'aggregate count', for: 'one total with no breakdown'},
      {command: 'aggregate query', for: 'statistics over all matching records, ungrouped'},
      {command: 'query', for: 'the records themselves'},
    ],
  }
  static positionalFlags = {table: true}
static summary = 'Count or aggregate records per value of one or more fields (group by).'

  async run(): Promise<void> {
    const { flags } = await this.parse(AggregateGroup);
    const displayService = new AggregateDisplayService();

    // The Stats API ignores a condition on a field the table does not have, as the Table API does.
    if (flags.validate) {
      await validateFields(schemaReader(this.instance), {bin: this.config.bin, fields: fieldList([...flags['group-by'], ...(flags.avg ?? []), ...(flags.min ?? []), ...(flags.max ?? []), ...(flags.sum ?? [])]), query: flags.query, table: flags.table});
    }

    try {
      const aggregateQuery = new AggregateQuery(this.instance);

      this.log(`Running grouped aggregate on table: ${flags.table} (group by: ${flags['group-by'].join(', ')})`);

      const result = await aggregateQuery.groupBy({
        table: flags.table,
        query: flags.query,
        groupBy: flags['group-by'],
        count: flags.count,
        avgFields: flags.avg,
        minFields: flags.min,
        maxFields: flags.max,
        sumFields: flags.sum,
        having: flags.having,
        displayValue: flags['display-value'] ? 'all' : undefined,
      });

      const lines = displayService.formatGroupedResult(result.groups, flags.table, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when running grouped aggregate query.", error as Error);
      this.error(error as Error);
    }
  }
}
