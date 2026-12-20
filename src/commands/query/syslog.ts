/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { SyslogReader } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class QuerySyslog extends AuthenticatedCommand<typeof QuerySyslog> {

  static args = {}
static description = 'Returns up to --limit syslog records (100 by default) that match --query, an encoded query on the syslog ' +
    'table. No ordering is applied: add ^ORDERBYDESCsys_created_on for newest first. Nothing in the output says ' +
    'whether more records matched, so raise --limit if you receive exactly that many.\n\n' +
    'Useful columns: level (2 error, 1 warning, 0 information, -1 debug), source, message, sys_created_on. ' +
    'There is no time-window flag; filter on sys_created_on in the query.\n\n' +
    'Text output is a table of time, level, source and the first 60 characters of the message. --json returns ' +
    'the complete records.';
static examples = [
    {
      description: 'Errors from the last 15 minutes, newest first',
      command: '<%= config.bin %> <%= command.id %> --query "level=2^sys_created_onRELATIVEGT@minute@ago@15^ORDERBYDESCsys_created_on"',
    },
    {
      description: 'Query all recent syslog entries',
      command: '<%= config.bin %> <%= command.id %> --limit 50 --auth dev',
    },
    {
      description: 'Query syslog as JSON',
      command: '<%= config.bin %> <%= command.id %> --query "sourceLIKEincident" --json --auth dev',
    },
  ]
static flags = {
    'query': Flags.string({
      char: 'q',
      description: 'ServiceNow encoded query string for filtering syslog records',
      required: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of syslog records to return',
      required: false,
      default: 100,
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
    keywords: ['logs', 'errors', 'warnings', 'system log', 'syslog'],
    output: '{count, records[]}',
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

  async run(): Promise<void> {
    const { flags } = await this.parse(QuerySyslog);
    const displayService = new QueryDisplayService();

    try {
      const syslogReader = new SyslogReader(this.instance);

      this.log('Querying syslog records...');

      const records = await syslogReader.querySyslog(flags.query, flags.limit);

      const lines = displayService.formatSyslogResults(records, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when querying syslog.", error as Error);
      this.error(error as Error);
    }
  }
}
