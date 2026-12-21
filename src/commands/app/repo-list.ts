import {Flags} from '@oclif/core'
import { CompanyApplications, type CompanyApplicationsResponse } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { AppDisplayService, type AppListDocument } from '../../services/app-display.service.js';

export class RepoList extends AuthenticatedCommand<typeof RepoList> {

  static args = {
  }
  static description = 'Returns every application the company application repository shares with this instance: name, scope, ' +
    'sys_id, vendor, latest version, whether it is installed and at which version, whether it can be ' +
    'installed or upgraded, its dependencies and its three most recent versions, followed by counts. There is ' +
    'no limit and no filter by name.\n\n' +
    '--installed keeps the installed applications; --installable keeps those that are not installed and can ' +
    'be; when both are given --installed is used. --json returns the applications that were kept, with the ' +
    'number of versions of each in place of the version list, and without the counts by install state.'
  static enableJsonFlag = true
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'List all company repository applications',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --installed',
      description: 'List only installed applications',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --installable',
      description: 'List only installable (not installed) applications',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --installed --json',
      description: 'The installed applications as one JSON document',
    },
  ]
  static flags = {
    installable: Flags.boolean({
      char: 'n',
      default: false,
      description: 'Show only applications that are not installed and can be. Ignored when --installed is given.',
      required: false
    }),
    installed: Flags.boolean({
      char: 'i',
      default: false,
      description: 'Show only installed applications',
      required: false
    }),
    json: Flags.boolean({
      char: 'j',
      default: false,
      description: 'Print the applications as one JSON document',
      required: false
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['company applications', 'app repo', 'internal applications', 'available versions'],
    output: '{applications[{name, scope, sys_id, vendor, short_description, latest_version, current_version, isInstalled, can_install_or_upgrade, dependencies, available_versions}], total, processingTime}',
    seeAlso: ['app repo-install', 'store search', 'query app'],
    useFor: [
      'what the company repository offers and which versions exist',
      'which company applications are installed on an instance, and at which version',
      'the scope of an application, to pass to nex app repo-install',
    ],
    useInstead: [
      {command: 'store search', for: 'applications from the ServiceNow Store rather than the company repository'},
      {command: 'query app', for: 'any application on the instance by name, whatever its source'},
      {command: 'app repo-install', for: 'installing one of the listed applications'},
    ],
  }
static summary = 'List the applications in the company repository, with versions and install state.'

  async run(): Promise<AppListDocument> {
    const {flags} = await this.parse(RepoList);
    const display = new AppDisplayService();

    try {
      this.log("Fetching company repository applications...\n");

      const companyApps = new CompanyApplications(this.instance);
      const response: CompanyApplicationsResponse = await companyApps.getCompanyApplications();

      // --installed wins when both filters are given.
      const apps = display.filterApps(response.data, {installable: flags.installable, installed: flags.installed});

      // Text lines go through this.log, which prints nothing under --json; oclif prints the returned document.
      if (!this.jsonEnabled()) {
        for (const line of display.formatAppList(apps, false, response.dataProcessingTime)) {
          this.log(line);
        }
      }

      return display.appListDocument(apps, response.dataProcessingTime);
    } catch (error) {
      this._logger.error("Error occurred when fetching company applications.", error as Error);
      this.error(error as Error);
    }
  }
}
