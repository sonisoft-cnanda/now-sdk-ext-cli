/* eslint-disable @typescript-eslint/no-unused-vars */
 
 
import {Args, Command, Flags} from '@oclif/core'
import {  
  AppRepoApplication, 
  AppRepoInstallRequest,
  AppRepoOperationResult,
  CompanyApplication,
  CompanyApplications,
  Logger,
  NowStringUtil 
} from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js';

export class RepoInstall extends AuthenticatedCommand<typeof RepoInstall> {

  static args = {
  }
  static description = 'Looks the application up in the company application repository by --scope, installs --version (the ' +
    'latest by default) through the CI/CD app repo API, and waits for the install, polling every ' +
    '--poll-interval (5000 ms by default) for up to --timeout (1800000 ms, 30 minutes). After a successful ' +
    'install it reads the application back and reports the installed version.\n\n' +
    'If the application is already installed and no --version is given, nothing is installed and the command ' +
    'exits 0: pass --version to upgrade or reinstall. It stops with an error when the scope is not in the ' +
    'repository, or the repository says the application cannot be installed or upgraded. --no-wait starts the ' +
    'install and prints its progress id. The output is text only: --json prints nothing.\n\n' +
    'The CI/CD API needs the sn_cicd.sys_ci_automation role.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --scope x_my_custom_app',
      description: 'Install application by scope (latest version)',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --scope x_my_app --version 2.1.0',
      description: 'Install specific version of an application',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --scope x_my_app --no-wait',
      description: 'Install without waiting for completion',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -s x_my_app --timeout 3600000',
      description: 'Install with custom timeout (1 hour)',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -s x_my_app --log-level debug',
      description: 'Install with debug logging',
    },
  ]
  static flags = {
    'no-wait': Flags.boolean({
      char: 'w',
      default: false,
      description: 'Start the install and print its progress id without waiting',
      required: false
    }),
    'poll-interval': Flags.integer({
      default: 5000,
      description: 'Polling interval in milliseconds (default: 5000)',
      required: false
    }),
    scope: Flags.string({
      char: 's',
      description: 'Application scope (e.g., x_my_custom_app)',
      required: true
    }),
    timeout: Flags.integer({
      char: 't',
      default: 1_800_000,
      description: 'Installation timeout in milliseconds (default: 1800000 = 30 min)',
      required: false
    }),
    version: Flags.string({
      char: 'v',
      description: 'Version to install (the latest in the repository by default). Needed to upgrade or reinstall an installed application.',
      required: false
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['company applications', 'app repo', 'internal application', 'custom application', 'sn_cicd'],
    seeAlso: ['app repo-list', 'store install', 'app install'],
    useFor: [
      'installing an application your company published to its own repository',
      'upgrading such an application to a named version',
    ],
    useInstead: [
      {command: 'app repo-list', for: 'seeing what the company repository offers, and in which versions'},
      {command: 'store install', for: 'an application from the ServiceNow Store, by sys_id and version'},
      {command: 'app install', for: 'several applications at once from a batch file'},
      {command: 'store repair', for: 'reinstalling the version that is already installed'},
    ],
  }
static summary = 'Install an application from the company repository, by scope, and wait for it.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(RepoInstall);
    
    try {
      this.log("App Repository Install Command Executed.\n");
      
      if (NowStringUtil.isStringEmpty(flags.scope)) {
        this.error("Scope is required to install an application from the company repository");
        return;
      }
      
      // Step 1: Look up the application in the company repository
      this.log(`Looking up application with scope: ${flags.scope}...`);
      const companyApps = new CompanyApplications(this.instance);
      const app = await companyApps.getCompanyApplicationByScope(flags.scope);
      
      if (!app) {
        this.error(`Application with scope '${flags.scope}' not found in company repository`);
        return;
      }
      
      this.log(`✓ Found application: ${app.name}`);
      this.log(`  Scope:          ${app.scope}`);
      this.log(`  Sys ID:         ${app.sys_id}`);
      this.log(`  Latest Version: ${app.latest_version}`);
      this.log(`  Installed:      ${app.isInstalled ? 'Yes (v' + app.version + ')' : 'No'}`);
      
      // Check if already installed
      if (app.isInstalled && !flags.version) {
        this.log(`\n⚠️  Application is already installed (version ${app.version})`);
        this.log('To upgrade or reinstall, specify a different version with --version');
        return;
      }
      
      // Check if installation is allowed
      if (!app.can_install_or_upgrade) {
        this.error(`Application '${app.name}' cannot be installed or upgraded at this time`);
        return;
      }
      
      // Determine version to install
      const targetVersion = flags.version || app.latest_version;
      this.log(`\nTarget version: ${targetVersion}`);
      
      // Show dependencies if any
      if (app.dependencies) {
        this.log(`Dependencies: ${app.dependencies}`);
      }
      
      // Step 2: Prepare install request
      const installRequest: AppRepoInstallRequest = {
        scope: app.scope,
        sys_id: app.sys_id,
        version: targetVersion
      };
      
      this.log(`\nInitiating installation from company repository...`);
      
      const appRepo = new AppRepoApplication(this.instance);
      
      // Step 3: Install
      if (flags['no-wait']) {
        // Non-blocking installation
        const response = await appRepo.installFromAppRepo(installRequest);
        
        this.log(`✓ Installation initiated successfully`);
        this.log(`  Progress ID:     ${response.links.progress.id}`);
        this.log(`  Status:          ${response.status_label}`);
        this.log(`  Progress:        ${response.percent_complete}%`);
        this.log(`\nInstallation is running in the background.`);
        this.log(`Use the progress ID to monitor status if needed.`);
        
      } else {
        // Blocking installation with progress monitoring
        this.log(`Waiting for installation to complete...`);
        this.log(`(Poll interval: ${flags['poll-interval']}ms, Timeout: ${flags.timeout}ms)\n`);
        
        const result: AppRepoOperationResult = await appRepo.installFromAppRepoAndWait(
          installRequest,
          flags['poll-interval'],
          flags.timeout
        );
        
        if (result.success) {
          this.log('\n✓ Installation completed successfully!');
          this.log(`  Application:     ${app.name}`);
          this.log(`  Scope:           ${app.scope}`);
          this.log(`  Version:         ${targetVersion}`);
          this.log(`  Final Status:    ${result.status_label}`);
          this.log(`  Progress:        ${result.percent_complete}%`);
          
          // Verify installation
          this.log(`\nVerifying installation...`);
          const verifyApp = await companyApps.getCompanyApplicationByScope(app.scope);
          if (verifyApp?.isInstalled) {
            this.log(`✓ Verified: Application is now installed (version ${verifyApp.version})`);
          }
          
        } else {
          this.log('\n✗ Installation failed');
          this.log(`  Status:          ${result.status_label}`);
          this.log(`  Error:           ${result.error || result.status_message}`);
          this.error(`Installation failed: ${result.error || result.status_label}`);
        }
      }
      
    } catch (error) {
      this._logger.error("Error occurred when installing application from company repository.", error as Error);
      this.error(error as Error);
    }
  }
}

