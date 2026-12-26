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

export class BulkUpdate extends AuthenticatedCommand<typeof BulkUpdate> {

  static args = {}
static description = 'Finds the records that match --query, up to --limit, and sets the --data fields on each one, one request per ' +
    'record. Without --confirm nothing is changed: the run reports how many records matched and stops.\n\n' +
    'The match count stops at --limit (200 by default, 10000 at most; a larger value is refused as a usage error), ' +
    'so a count equal to the limit means that more may match. Raise --limit, or count first with nex aggregate ' +
    'count. The dry run gives the count only, not the records: nex query with the same --query shows them.\n\n' +
    'Before records are matched, every field of --query and every key of --data is looked up among the columns of the table, ' +
    'inherited ones included. The instance ignores a condition on a field the table does not have, and would update ' +
    'the records the rest of the query matches. So an unknown field stops the command with exit code 1, before ' +
    'the dry run as well, and so does a field that cannot be checked (a condition that cannot be read, or columns ' +
    'that cannot be read): for a bulk change only --no-validate skips the check.\n\n' +
    'A record that fails is listed in errors[] and the rest continue. When any record failed the command exits 1, ' +
    'with the result still printed. A dry run exits 0. ' +
    '--json returns {table, dryRun, matchCount, updatedCount, success, errors[], executionTimeMs}.';
static examples = [
    {
      description: 'Dry run — see how many records would be updated',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true^priority=5" --data \'{"priority":"4"}\'',
    },
    {
      description: 'Execute the update (requires --confirm)',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true^priority=5" --data \'{"priority":"4"}\' --confirm',
    },
    {
      description: 'Update with custom limit',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "state=1" --data \'{"assignment_group":"group-sys-id"}\' --limit 500 --confirm',
    },
    {
      description: 'Update as JSON output',
      command: '<%= config.bin %> <%= command.id %> --table incident --query "active=true" --data \'{"state":"6"}\' --confirm --json',
    },
  ]
static flags = {
    'table': Flags.string({
      char: 't',
      description: 'Table name to update records in',
      required: true,
    }),
    'query': Flags.string({
      char: 'q',
      description: 'Encoded query to match records',
      required: true,
    }),
    'data': Flags.string({
      char: 'd',
      description: 'JSON object of field=value pairs to apply (e.g. \'{"priority":"4","state":"2"}\')',
      required: true,
    }),
    'confirm': Flags.boolean({
      description: 'Execute the update (without this flag, performs a dry run)',
      required: false,
      default: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of records to update, from 1 to 10000 (default 200). A value outside that range is refused.',
      required: false,
      default: 200,
    }),
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of --query and every key of --data against the columns of the table before anything is changed, and stop ' +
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
    keywords: ['mass update', 'update many records', 'update where', 'set a field on all', 'dry run'],
    output: '{table, dryRun, matchCount, updatedCount, success, errors[{sysId, error}], executionTimeMs}',
    seeAlso: ['bulk delete', 'batch update', 'aggregate count', 'query'],
    useFor: [
      'setting the same field values on every record that matches a query',
      'seeing how many records a change would touch before making it',
    ],
    useInstead: [
      {command: 'batch update', for: 'different values for each record, listed by sys_id in a file'},
      {command: 'aggregate count', for: 'only counting the matches; the dry run count stops at --limit'},
      {command: 'task assign', for: 'assigning one task by its number'},
      {command: 'metadata update', for: 'application files (script includes, business rules), with the update set capture verified'},
    ],
  }
static summary = 'Set the same field values on every record matching a query. Dry run unless --confirm.'

  /** A --limit that core would lower without saying so, or that selects nothing, is refused before a credential is looked for. */
  protected checkInput(): void {
    this.changes()
    const limit = this.flags.limit as number
    if (limit < 1 || limit > MAX_LIMIT) {
      throw usageError(`--limit must be from 1 to ${MAX_LIMIT}: ${limit} was given.`, [
        `One run updates at most ${MAX_LIMIT} records. For more, narrow --query and run once for each part.`,
      ])
    }
  }

async run(): Promise<void> {
    const { flags } = await this.parse(BulkUpdate);
    const displayService = new BulkDisplayService();
    let failed = false;

    try {
      const data = this.changes();

      // A condition on a field the table does not have is ignored, and the change would reach other records.
      if (flags.validate) {
        await validateFields(schemaReader(this.instance), {bin: this.config.bin, fields: Object.keys(data), query: flags.query, strict: {action: 'bulk update'}, table: flags.table});
      }

      const ops = new QueryBatchOperations(this.instance);

      if (flags.confirm) {
        this.log(`Executing bulk update on table: ${flags.table}`);
      } else {
        this.log(`Dry run — bulk update on table: ${flags.table}`);
      }

      const result = await ops.queryUpdate({
        table: flags.table,
        query: flags.query,
        data,
        confirm: flags.confirm,
        limit: flags.limit,
        onProgress: (message: string) => {
          this.log(`  ${message}`);
        },
      });

      const lines = displayService.formatUpdateResult(result, flags.table, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      // A record in errors[] is a failure whatever success says. A dry run has neither.
      failed = !result.success || result.errors.length > 0;
    } catch (error) {
      this._logger.error("Error occurred during bulk update.", error as Error);
      this.error(error as Error);
    }

    // A record that was not updated is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }

  /** --data as an object of column values. An array or a string would be sent to every record that matches. */
  private changes(): Record<string, unknown> {
    const example = `Example: ${this.config.bin} bulk update --table incident --query "active=true^priority=5" --data '{"state":"7"}'`
    let data: unknown
    try {
      data = JSON.parse(this.flags.data as string)
    } catch {
      throw usageError('--data is not valid JSON. It takes an object of column names and values.', [example])
    }

    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
      throw usageError('--data must be a JSON object with at least one column, such as {"state":"7"}.', [example])
    }

    return data as Record<string, unknown>
  }
}
