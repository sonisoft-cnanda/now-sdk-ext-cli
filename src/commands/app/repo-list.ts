/* eslint-disable @typescript-eslint/no-unused-vars */
 
 
import {Args, Command, Flags} from '@oclif/core'
import {  CompanyApplication, CompanyApplications, CompanyApplicationsResponse, Logger } from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js';

export class RepoList extends AuthenticatedCommand<typeof RepoList> {

  static args = {
  }
  static description = 'Returns every application the company application repository shares with this instance: name, scope, ' +
    'sys_id, vendor, latest version, whether it is installed and at which version, whether it can be ' +
    'installed or upgraded, its dependencies and its three most recent versions, followed by counts. There is ' +
    'no limit and no filter by name.\n\n' +
    '--installed keeps the installed applications; --installable keeps those that are not installed and can ' +
    'be; when both are given --installed is used. Read the text output: --json prints nothing at present.'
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
      description: 'Accepted, but prints nothing at present: read the text output',
      required: false
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['company applications', 'app repo', 'internal applications', 'available versions'],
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

  async run(): Promise<void> {
    const {args, flags} = await this.parse(RepoList);
    
    try {
      this.log("Fetching company repository applications...\n");

      const companyApps = new CompanyApplications(this.instance);
      const response: CompanyApplicationsResponse = await companyApps.getCompanyApplications();
      
      let apps = response.data;
      
      // Apply filters
      if (flags.installed) {
        apps = apps.filter(app => app.isInstalled);
      } else if (flags.installable) {
        apps = apps.filter(app => !app.isInstalled && app.can_install_or_upgrade);
      }
      
      // Output results
      if (flags.json) {
        // JSON output
        this.log(JSON.stringify({
          applications: apps.map(app => ({
            available_versions: app.versions.length,
            can_install_or_upgrade: app.can_install_or_upgrade,
            current_version: app.version || null,
            dependencies: app.dependencies || null,
            isInstalled: app.isInstalled,
            latest_version: app.latest_version,
            name: app.name,
            scope: app.scope,
            short_description: app.short_description,
            sys_id: app.sys_id,
            vendor: app.vendor
          })),
          processingTime: response.dataProcessingTime,
          total: apps.length
        }, null, 2));
      } else {
        // Human-readable output
        this.log(`Found ${apps.length} application(s)`);
        this.log(`Processing Time: ${response.dataProcessingTime}ms\n`);
        
        if (apps.length === 0) {
          this.log("No applications found matching the specified criteria.");
          return;
        }
        
        this.log("─".repeat(100));
        
        for (const [index, app] of apps.entries()) {
          this.log(`${index + 1}. ${app.name}`);
          this.log(`   Scope:           ${app.scope}`);
          this.log(`   Sys ID:          ${app.sys_id}`);
          this.log(`   Vendor:          ${app.vendor}`);
          this.log(`   Latest Version:  ${app.latest_version}`);
          this.log(`   Installed:       ${app.isInstalled ? 'Yes (v' + app.version + ')' : 'No'}`);
          this.log(`   Can Install:     ${app.can_install_or_upgrade ? 'Yes' : 'No'}`);
          
          if (app.dependencies) {
            this.log(`   Dependencies:    ${app.dependencies}`);
          }
          
          if (app.short_description) {
            this.log(`   Description:     ${app.short_description}`);
          }
          
          this.log(`   Available Versions: ${app.versions.length}`);
          
          if (app.versions.length > 0) {
            const recentVersions = app.versions.slice(-3).reverse();
            this.log(`   Recent Versions:`);
            for (const v of recentVersions) {
              this.log(`     - v${v.version} (${v.publish_date_display})`);
            }
          }
          
          this.log("─".repeat(100));
        }
        
        this.log(`\nTotal: ${apps.length} application(s)`);
        
        // Show summary statistics
        const installedCount = apps.filter(a => a.isInstalled).length;
        const installableCount = apps.filter(a => !a.isInstalled && a.can_install_or_upgrade).length;
        
        this.log("\nSummary:");
        this.log(`  Installed:   ${installedCount}`);
        this.log(`  Installable: ${installableCount}`);
        this.log(`  Other:       ${apps.length - installedCount - installableCount}`);
      }
      
    } catch (error) {
      this._logger.error("Error occurred when fetching company applications.", error as Error);
      this.error(error as Error);
    }
  }
}

