/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { QueryBatchOperations } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { usageError } from '../../common/exit-codes.js'
import { schemaReader, validateFields } from '../../common/query-fields.js'
import { BulkDisplayService } from '../../services/bulk-display.service.js'

/** Core's QueryBatchOperations lowers a larger limit to this without a word, so the command refuses it. */
const MAX_LIMIT = 10_000;

export class BulkDelete extends AuthenticatedCommand<typeof BulkDelete> {

  static args = {}
static description = 'Finds the records that match --query, up to --limit, and deletes each one, one request per record. Without ' +
    '--confirm nothing is deleted: the run reports how many records matched and stops. nex has no command that ' +
    'restores a deleted record.\n\n' +
    'The match count stops at --limit (200 by default, 10000 at most; a larger value is refused as a usage error), ' +
    'so a count equal to the limit means that more may match, and one confirmed run deletes at most that many. ' +
    'Count first with nex aggregate count. The dry run gives the count only, not the records: nex query with the ' +
    'same --query shows them.\n\n' +
    'Before records are matched, every field of --query is looked up among the columns of the table, ' +
    'inherited ones included. The instance ignores a condition on a field the table does not have, and would delete ' +
    'the records the rest of the query matches. So an unknown field stops the command with exit code 1, before ' +
    'the dry run as well, and so does a field that cannot be checked (a condition that cannot be read, or columns ' +
    'that cannot be read): for a bulk change only --no-validate skips the check.\n\n' +
    'A record that fails is listed in errors[] and the rest continue. When any record failed the command exits 1, ' +
    'with the result still printed. A dry run exits 0. ' +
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
      description: 'Maximum number of records to delete, from 1 to 10000 (default 200). A value outside that range is refused.',
      required: false,
      default: 200,
    }),
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of --query against the columns of the table before anything is deleted, and stop ' +
        'when one is unknown or cannot be checked. Default on; --no-validate skips the check',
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

  /** A --limit that core would lower without saying so, or that selects nothing, is refused before a credential is looked for. */
  protected checkInput(): void {
    const limit = this.flags.limit as number
    if (limit < 1 || limit > MAX_LIMIT) {
      throw usageError(`--limit must be from 1 to ${MAX_LIMIT}: ${limit} was given.`, [
        `One run deletes at most ${MAX_LIMIT} records. For more, run the command again: deleted records no longer match.`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(BulkDelete);
    const displayService = new BulkDisplayService();
    let failed = false;

    try {
      // A condition on a field the table does not have is ignored, and the change would reach other records.
      if (flags.validate) {
        await validateFields(schemaReader(this.instance), {bin: this.config.bin, query: flags.query, strict: {action: 'bulk delete'}, table: flags.table});
      }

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

      // A record in errors[] is a failure whatever success says. In a dry run, so is a cascade preview that is
      // incomplete or left its job on the instance.
      failed = !result.success || result.errors.length > 0 || Boolean(result.cascadeError)
        || (result.cascade !== undefined && result.cascade.job.status !== 'deleted');
    } catch (error) {
      this._logger.error("Error occurred during bulk delete.", error as Error);
      this.error(error as Error);
    }

    // A record that was not deleted is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }
}
