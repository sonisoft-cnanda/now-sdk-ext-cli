/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { TableAPIRequest } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { pageOf, shellWord } from '../../common/paging.js'
import { tableRecords } from '../../common/table-result.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class QueryApp extends AuthenticatedCommand<typeof QueryApp> {

  static args = {}
  static description = 'Returns one page of applications from sys_scope whose name contains --search: --limit (20 by ' +
    'default) from --offset (0), sorted by name, each with its sys_id, name, scope, version, active flag and short ' +
    'description. --active keeps the active ones.\n\n' +
    'Whether more applications match is said. The instance reports how many match in all: when more exist than ' +
    'this page holds, the text ends with how many more and the exact command for the next page, --offset filled ' +
    'in, and --json carries more, total and next {command, offset}. A page shorter than --limit is not the end: ' +
    'the instance leaves out records this user may not read after counting them, so go by more. A response ' +
    'without a list of records fails with exit code 1.\n\n' +
    'The text table shows name, scope, version and active, with long names cut; the sys_id and short ' +
    'description are in --json only. Only the name is searched: for an application by its scope, use nex ' +
    'query --table sys_scope --query "scope=x_acme_app".'
  static examples = [
    {
      description: 'Search for ITSM applications',
      command: '<%= config.bin %> <%= command.id %> --search "ITSM"',
    },
    {
      description: 'Search active apps only',
      command: '<%= config.bin %> <%= command.id %> --search "HR" --active',
    },
    {
      description: 'The next page: what the output names when more applications match',
      command: '<%= config.bin %> <%= command.id %> --search "ITSM" --limit 20 --offset 20 --json',
    },
  ]
  static flags = {
    'search': Flags.string({
      char: 's',
      description: 'Text the application name must contain',
      required: true,
    }),
    'active': Flags.boolean({
      description: 'Only show active applications',
      required: false,
      default: false,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Applications per page, 1 or more. Default 20',
      required: false,
      default: 20,
      min: 1,
    }),
    'offset': Flags.integer({
      description: 'Skip this many matching applications: the page to read. Default 0. The output names the next page\'s --offset when more match',
      required: false,
      default: 0,
      min: 0,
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
    keywords: ['installed applications', 'sys_scope', 'scoped app', 'find application', 'application version', 'next page', 'offset'],
    output: '{apps[{sys_id, name, scope, version, active, short_description, source}], count, search, offset, limit, total, more, next{command, offset}}: next only while more is true',
    seeAlso: ['scope', 'store search', 'app repo-list'],
    useFor: [
      'whether an application is on the instance, and at which version',
      'the sys_id and scope of an application, for nex app uninstall or nex scope set',
    ],
    useInstead: [
      {command: 'store search', for: 'applications in the ServiceNow Store, including ones that are not installed'},
      {command: 'app repo-list', for: 'applications in your company repository'},
      {command: 'scope', for: 'the application that is current now'},
      {command: 'query', for: 'records of any other table'},
    ],
  }
static summary = 'Find applications on the instance by part of their name: scope, version, active.'

  async run(): Promise<void> {
    const { flags } = await this.parse(QueryApp);
    const displayService = new QueryDisplayService();

    try {
      const tableAPI = new TableAPIRequest(this.instance);

      this.log(`Searching for applications matching: "${flags.search}"`);

      let query = `nameLIKE${flags.search}`;
      if (flags.active) {
        query += '^active=true';
      }

      // A fixed order, so that one page does not repeat or skip applications of another: by name, and by sys_id
      // among applications with the same name.
      query += '^ORDERBYname^ORDERBYsys_id';

      const queryParams: Record<string, any> = {
        sysparm_query: query,
        sysparm_limit: flags.limit,
        sysparm_offset: flags.offset,
        sysparm_display_value: 'false',
        sysparm_fields: 'sys_id,name,scope,version,active,short_description',
      };

      // A response without a list of records is a failure, not "no applications".
      const {records, total} = tableRecords(await tableAPI.get<{ result: any[] }>('sys_scope', queryParams), 'sys_scope');

      // Add source field for display
      const apps = records.map((r: any) => ({ ...r, source: 'sys_scope' }));

      const page = pageOf(apps.length, flags.offset, flags.limit, total);
      const next = page.nextOffset === undefined ? undefined : this.nextPage(page.nextOffset);
      const lines = displayService.formatAppResults(apps, flags.search, flags.json ?? false, {next, page, total});
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when searching for applications.", error as Error);
      this.error(error as Error);
    }
  }

  /** The command that reads the page at `offset`: this command line with that --offset. */
  private nextPage(offset: number): string {
    const {flags} = this
    const words = [this.config.bin, 'query', 'app', '--search', shellWord(flags.search as string)]
    if (flags.active) words.push('--active')
    words.push('--limit', String(flags.limit), '--offset', String(offset))
    if (flags.json) words.push('--json')
    if (flags.auth) words.push('--auth', shellWord(flags.auth as string))
    return words.join(' ')
  }
}
