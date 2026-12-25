/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { QueryBatchOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { BulkDisplayService } from '../../services/bulk-display.service.js'

export class BulkDelete extends AuthenticatedCommand<typeof BulkDelete> {

  static args = {}
static description = 'Finds the records that match --query, up to --limit, and deletes each one, one request per record. Without ' +
    '--confirm nothing is deleted: the run reports how many records matched and stops. nex has no command that ' +
    'restores a deleted record.\n\n' +
    'The match count stops at --limit (200 by default; a value above 10000 is lowered to 10000), so a count equal ' +
    'to the limit means that more may match, and one confirmed run deletes at most that many. Count first with ' +
    'nex aggregate count. The dry run gives the count only, not the records: nex query with the same --query ' +
    'shows them.\n\n' +
    'A record that fails is listed in errors[] and the rest continue. The command still exits 0, so check success. ' +
    '--json returns {table, dryRun, matchCount, deletedCount, success, errors[], executionTimeMs}.';
static examples = [
    {
      description: 'Dry run — see how many records would be deleted',
      command: '<%= config.bin %> <%= command.id %> --table u_temp_import --query "sys_created_on<2024-01-01"',
    },
    {
      description: 'Dry run that also shows what the delete would take with it',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=false" --preview-cascade --auth dev',
    },
    {
      description: 'Execute the delete (requires --confirm)',
      command: '<%= config.bin %> <%= command.id %> --table u_temp_import --query "sys_created_on<2024-01-01" --confirm',
    },
    {
      description: 'Delete with custom limit',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=false^closed_at<2023-01-01" --limit 1000 --confirm',
    },
    {
      description: 'Delete as JSON output',
      command: '<%= config.bin %> <%= command.id %> --table u_staging --query "processed=true" --confirm --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name to delete records from',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'Encoded query to match records for deletion',
      required: true,
    }),
    'confirm': Flags.boolean({
      description: 'Execute the delete (without this flag, performs a dry run)',
      required: false,
      default: false,
    }),
    'preview-cascade': Flags.boolean({
      description: 'In a dry run, also show what the delete would take with it, by table. Creates and removes a preview job, so it needs write permission',
      required: false,
      default: false,
      exclusive: ['confirm'],
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of records to delete (default 200, max 10000)',
      required: false,
      default: 200,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['mass delete', 'remove records', 'purge', 'clean up', 'delete where', 'dry run'],
    output: '{table, dryRun, matchCount, deletedCount, success, errors[{sysId, error}], executionTimeMs}',
    seeAlso: ['bulk update', 'aggregate count', 'query', 'xml export'],
    useFor: [
      'removing every record that matches a query, such as test or staging data',
      'seeing how many records a delete would remove before making it',
    ],
    useInstead: [
      {command: 'metadata delete', for: 'one application file (script include, business rule), with its deletion captured in an update set'},
      {command: 'acl delete', for: 'an access control'},
      {command: 'bulk update', for: 'deactivating or changing records and keeping them'},
      {command: 'record references', for: 'seeing first what refers to a record you mean to delete'},
    ],
  }
static summary = 'Delete every record matching a query. Dry run unless --confirm.'

  async run(): Promise<void> {
    const { flags } = await this.parse(BulkDelete);
    const displayService = new BulkDisplayService();

    try {
      const ops = new QueryBatchOperations(this.instance);

      if (flags.confirm) {
        this.log(`Executing bulk delete on table: ${flags.table}`);
      } else {
        this.log(`Dry run — bulk delete on table: ${flags.table}`);
      }

      const result = await ops.queryDelete({
        table: flags.table,
        query: flags.query,
        confirm: flags.confirm,
        limit: flags.limit,
        ...(flags['preview-cascade'] ? { previewCascade: true } : {}),
        onProgress: (message: string) => {
          this.log(`  ${message}`);
        },
      });

      const lines = displayService.formatDeleteResult(result, flags.table, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      // The dry run is complete, but something is unknown or was left on the instance.
      if (result.cascadeError || (result.cascade && result.cascade.job.status !== 'deleted')) process.exitCode = 1;

    } catch (error) {
      this._logger.error("Error occurred during bulk delete.", error as Error);
      this.error(error as Error);
    }
  }
}
