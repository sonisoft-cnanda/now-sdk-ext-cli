/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { SyslogReader } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { DURATION_FORMS, parseDuration } from '../../common/duration.js'
import { usageError } from '../../common/exit-codes.js'
import { schemaReader, validateFields } from '../../common/query-fields.js'
import { SYSLOG_LEVEL_LIST, syslogLevel, syslogQuery } from '../../common/syslog-query.js'
import { checkedRecords } from '../../common/table-result.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

/** The most entries one read returns. The read is a single request, with no paging. */
const MAX_LIMIT = 10_000

export class QuerySyslog extends AuthenticatedCommand<typeof QuerySyslog> {

  static args = {}
static description = `Returns up to --limit entries of the syslog table (100 by default, ${MAX_LIMIT} at most), newest first. ` +
    '--since, --level and --query narrow the read, and every one that is given applies. A --query with its own ' +
    '^ORDERBY replaces the newest-first order. The read is one request: there is no --offset, and the total ' +
    'number of matching entries is not reported. A result that reaches --limit says that more entries may match, ' +
    'in a line under the table and as more (and limitReached) in --json. To read the entries before the oldest ' +
    'one shown, add a condition on sys_created_on to --query: "sys_created_on<2026-12-21 02:00:00".\n\n' +
    '--since takes a whole number and a unit: s, m, h or d, as in 90s, 15m, 2h, 1d. The window is measured back ' +
    'from this machine\'s clock and sent as a UTC timestamp on sys_created_on, so a clock that differs from the ' +
    'instance\'s moves the window by the difference. --json returns the query that was sent.\n\n' +
    `--level takes a name and filters on the value the level column stores: ${SYSLOG_LEVEL_LIST}. The output ` +
    'shows the stored value. For several levels, or a level with another value, filter with --query: "levelIN1,2".\n\n' +
    'Columns to filter on with --query: level, source, message, sys_created_on (UTC). Text output is a table of ' +
    'time, level, source and the first 60 characters of the message. --json returns the complete records.\n\n' +
    'Before the read, every field of the query that is sent (the one --since and --level build, with --query in ' +
    'it) is looked up among the columns of syslog. The instance ignores a condition on a field the table does not ' +
    'have, so an unknown field fails with exit code 1 and names the column it most likely meant. What cannot be ' +
    'checked is reported on stderr, and the read goes ahead. --no-validate skips the check. A response without a ' +
    'list of entries fails with exit code 1; it is never shown as no entries.';
static examples = [
    {
      description: 'Errors from the last 15 minutes, newest first',
      command: '<%= config.bin %> <%= command.id %> --since 15m --level error',
    },
    {
      description: 'Warnings from one source in the last two hours, as JSON',
      command: '<%= config.bin %> <%= command.id %> --since 2h --level warning --query "sourceLIKEincident" --json',
    },
    {
      description: 'Errors and warnings from the last day',
      command: '<%= config.bin %> <%= command.id %> --since 1d --query "levelIN1,2" --limit 500',
    },
    {
      description: 'The 50 newest entries of any level',
      command: '<%= config.bin %> <%= command.id %> --limit 50',
    },
  ]
static flags = {
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query on the syslog table. Applies together with --since and --level',
      required: false,
    }),
    'since': Flags.string({
      description: 'Only entries created within this long before now: a whole number and a unit, s, m, h or d ' +
        '(90s, 15m, 2h, 1d). Measured back from this machine\'s clock',
      required: false,
    }),
    'level': Flags.string({
      description: `Only entries of one level, by name: ${SYSLOG_LEVEL_LIST}. Case does not matter`,
      required: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: `Maximum number of entries to return, from 1 to ${MAX_LIMIT}. Default 100`,
      required: false,
      default: 100,
      min: 1,
      max: MAX_LIMIT,
    }),
    'validate': Flags.boolean({
      allowNo: true,
      description: 'Check the fields of the query against the columns of syslog before the read, and fail on one it ' +
        'does not have. Default on; --no-validate sends the query unchecked',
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
    keywords: ['logs', 'errors', 'warnings', 'system log', 'syslog', 'last 15 minutes', 'time window', 'since', 'more entries'],
    output: '{count, limit, more, limitReached, query, records[]}: more (the same as limitReached) is true when the read stopped at --limit',
    seeAlso: ['log', 'flow logs'],
    useFor: [
      'recent errors or warnings in the system log',
      'log entries from one source or from a time window',
    ],
    useInstead: [
      {command: 'log', for: 'watching the log live (it tails until interrupted)'},
      {command: 'flow logs', for: 'the log of one flow run'},
    ],
  }
static summary = 'Read system log entries once and return. To follow the log live, use nex log.'

  /** A duration or a level name that is not one: said before a credential is looked for, with what is accepted. */
  protected checkInput(): void {
    const {level, since} = this.flags
    const command = `${this.config.bin} query syslog`
    if (since !== undefined && parseDuration(since) === undefined) {
      throw usageError(`"${since}" is not a duration that --since accepts.`, [
        `Give ${DURATION_FORMS}.`,
        `Example: ${command} --since 15m`,
      ])
    }

    if (level !== undefined && syslogLevel(level) === undefined) {
      throw usageError(`"${level}" is not a level that --level accepts.`, [
        `Levels: ${SYSLOG_LEVEL_LIST}.`,
        `For a level with another stored value: ${command} --query "level=<value>"`,
      ])
    }
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(QuerySyslog);
    const displayService = new QueryDisplayService();
    // checkInput() has accepted both values.
    const window = flags.since === undefined ? undefined : parseDuration(flags.since);
    const query = syslogQuery({
      level: flags.level === undefined ? undefined : syslogLevel(flags.level)?.value,
      query: flags.query,
      since: window === undefined ? undefined : new Date(Date.now() - window),
    });

    // Only what the caller wrote: the window, the level and the order are this command's own columns.
    if (flags.validate) {
      await validateFields(schemaReader(this.instance), {bin: this.config.bin, query: flags.query, table: 'syslog'});
    }

    try {
      const syslogReader = new SyslogReader(this.instance);

      this.log(`Querying syslog records: ${query}`);

      // Core refuses a failed status and a missing result; anything else that is not a list of entries is refused here.
      const records = checkedRecords(await syslogReader.querySyslog(query, flags.limit), 'syslog');

      const lines = displayService.formatSyslogResults(records, flags.json ?? false, {limit: flags.limit, query});
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when querying syslog.", error as Error);
      this.error(error as Error);
    }
  }
}
