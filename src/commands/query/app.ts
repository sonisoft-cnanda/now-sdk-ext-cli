/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { TableAPIRequest } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { tableRecords } from '../../common/table-result.js'
import { QueryDisplayService } from '../../services/query-display.service.js'

export class QueryApp extends AuthenticatedCommand<typeof QueryApp> {

  static args = {}
  static description = 'Returns up to --limit applications (20 by default) from sys_scope whose name contains --search, each ' +
    'with its sys_id, name, scope, version, active flag and short description. --active keeps the active ' +
    'ones. No ordering is applied. The text says how many matched in all when the instance reports it (20 of 35 ' +
    'results); --json does not. A response without a list of records fails with exit code 1.\n\n' +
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
      description: 'Maximum number of results to return',
      required: false,
      default: 20,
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
    keywords: ['installed applications', 'sys_scope', 'scoped app', 'find application', 'application version'],
    output: '{apps[{sys_id, name, scope, version, active, short_description, source}], count, search}',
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

      const queryParams: Record<string, any> = {
        sysparm_query: query,
        sysparm_limit: flags.limit,
        sysparm_display_value: 'false',
        sysparm_fields: 'sys_id,name,scope,version,active,short_description',
      };

      // A response without a list of records is a failure, not "no applications".
      const {records, total} = tableRecords(await tableAPI.get<{ result: any[] }>('sys_scope', queryParams), 'sys_scope');

      // Add source field for display
      const apps = records.map((r: any) => ({ ...r, source: 'sys_scope' }));

      const lines = displayService.formatAppResults(apps, flags.search, flags.json ?? false, {total});
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error occurred when searching for applications.", error as Error);
      this.error(error as Error);
    }
  }
}
