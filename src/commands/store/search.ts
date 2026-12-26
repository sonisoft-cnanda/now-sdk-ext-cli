 

import { Flags } from '@oclif/core'
import { APP_TAB_CONTEXT, ApplicationManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { mayHaveMore } from '../../common/list-paging.js'
import { shellWord } from '../../common/paging.js'
import { formatSearchResults } from '../../services/store-app-display.service.js'

export class Search extends AuthenticatedCommand<typeof Search> {

  static args = {
  }
  static description = 'Returns up to --limit applications (20 by default) from one tab of the Application Manager: ' +
    'available_for_you (the default), installed, or updates. --term filters the tab by keyword; without it ' +
    'the tab is listed. --offset skips that many: the page to read.\n\n' +
    'The Application Manager does not report how many applications match in all. A page that holds --limit ' +
    'applications says that more may match and gives the command for the next page, --offset filled in; a ' +
    'shorter page says nothing more. --json is the array of applications, so compare its length with --limit: as ' +
    'long as it is, read the next page with --offset.\n\n' +
    'The text output lists each application with its name, scope, version, latest version when it differs, ' +
    'whether it is installed, vendor and sys_id. --json returns the full application records as an array, ' +
    'with can_install_or_upgrade and more. The sys_id and a version are what nex store install and nex store ' +
    'update take.\n\n' +
    'It changes nothing, but it is sent as a POST, which the permission flags count as a write: --read-only ' +
    'and --deny-write refuse it.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --term "ITSM"',
      description: 'Search for applications matching a term',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --tab installed',
      description: 'List installed applications',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --tab updates --limit 10',
      description: 'List applications with available updates',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --tab installed --limit 20 --offset 20',
      description: 'The next page of installed applications',
    },
  ]
  static flags = {
    limit: Flags.integer({
      default: 20,
      description: 'Applications per page, 1 or more. Default 20',
      min: 1,
      required: false,
    }),
    offset: Flags.integer({
      default: 0,
      description: 'Skip this many applications: the page to read. Default 0. The text names the next page\'s --offset when the page is full',
      min: 0,
      required: false,
    }),
    tab: Flags.string({
      default: 'available_for_you',
      description: 'Application Manager tab to list: available_for_you (not installed), installed, or updates',
      options: ['available_for_you', 'installed', 'updates'],
      required: false,
    }),
    term: Flags.string({
      char: 't',
      description: 'Keyword to filter by; without it the whole tab is listed',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['servicenow store', 'application manager', 'available updates', 'installed applications', 'next page', 'offset'],
    output: '[{sys_id, name, scope, version, latest_version, vendor, isInstalled, can_install_or_upgrade, ...}]',
    seeAlso: ['store install', 'store update', 'query app'],
    useFor: [
      'finding a Store application and its sys_id before installing it',
      'which installed Store applications have an update available (--tab updates)',
      'listing the Store applications installed on an instance (--tab installed)',
    ],
    useInstead: [
      {command: 'query app', for: 'any application on the instance by name, read from sys_scope'},
      {command: 'app repo-list', for: 'applications in your company repository rather than the Store'},
      {command: 'store install', for: 'installing an application you have found'},
    ],
  }
static summary = 'List or search ServiceNow Store applications: available, installed, or with updates.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Search)

    try {
      const tab = flags.tab as string
      const {term} = flags
      const limit = flags.limit as number

      this.log(`Searching store applications (tab: ${tab})...`)
      if (term) {
        this.log(`Search term: ${term}`)
      }

      const appMgr = new ApplicationManager(this.instance)
      const offset = flags.offset as number
      const results = await appMgr.searchApplications({
        limit,
        // Sent only for a page after the first, as before --offset existed.
        ...(offset > 0 ? {offset} : {}),
        searchKey: term,
        tabContext: tab as APP_TAB_CONTEXT,
      })

      // No total comes back: a full page is the only sign that more may match.
      const next = Array.isArray(results) && mayHaveMore(results.length, limit) ? this.nextPage(offset + results.length) : undefined
      const lines = formatSearchResults(results, flags.json ?? false, {limit, next, offset})
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when searching store applications.", error as Error)
      this.error(error as Error)
    }
  }

  /** The command that reads the page at `offset`: this command line with that --offset. */
  private nextPage(offset: number): string {
    const {flags} = this
    const words = [this.config.bin, 'store', 'search', '--tab', flags.tab as string]
    if (flags.term) words.push('--term', shellWord(flags.term as string))
    words.push('--limit', String(flags.limit), '--offset', String(offset))
    if (flags.auth) words.push('--auth', shellWord(flags.auth as string))
    return words.join(' ')
  }
}
