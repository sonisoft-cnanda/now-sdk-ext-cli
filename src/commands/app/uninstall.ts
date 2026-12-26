/* eslint-disable @typescript-eslint/no-unused-vars */
 
import {Args, Command, Flags} from '@oclif/core'
import {  Application, ApplicationManager, BackgroundScriptExecutor , Logger, NowStringUtil , ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js';

export class Uninstall extends AuthenticatedCommand<typeof Uninstall> {

  static args = {
  }
  static description = 'Removes the application, waits for the uninstall to finish and checks that the application is gone. A ' +
    'Store application is uninstalled; any other scoped application is deleted with the delete-all option of ' +
    'the platform, which removes what it contains. There is no confirmation step and no undo.\n\n' +
    'The application is first made the current application of the session. Both --applicationId (the sys_id ' +
    'of the application) and --scope are required. The output is progress text only: --json prints nothing. ' +
    'Running nex app with --uninstall is the same operation.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --applicationId a1b2c3d4e5f6 --scope x_my_custom_app',
      description: 'Uninstall an application by sys_id and scope',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -i a1b2c3d4e5f6 -s x_my_custom_app --log-level debug',
      description: 'Uninstall with enhanced debug logging',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -i a1b2c3d4e5f6 -s x_my_custom_app',
      description: 'Uninstall using short flags',
    },
  ]
  static flags = {
    applicationId: Flags.string({char: 'i', description: 'sys_id of the application to uninstall', required: true}),
    scope: Flags.string({char: 's', description: 'Scope of the application, e.g. x_my_custom_app', required: true}),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['remove application', 'delete application', 'clean up instance'],
    seeAlso: ['query app', 'app', 'app repo-list'],
    useFor: [
      'removing a Store application from an instance',
      'deleting a custom scoped application, for example to clean up a test instance',
    ],
    useInstead: [
      {command: 'query app', for: 'finding the sys_id and scope of the application first'},
      {command: 'store repair', for: 'a broken installed application: repair reinstalls it without removing it'},
    ],
  }
static summary = 'Uninstall an application from the instance, by its sys_id and scope.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Uninstall);
    
    this.log("App Uninstall Command Executed.");
    
    if(!isNilOrEmpty(flags.applicationId) && !isNilOrEmpty(flags.scope)){
      try{
        this.log("Uninstalling app");
  
        if(NowStringUtil.isStringEmpty(flags.applicationId)){
          this.error("Application ID is required when uninstalling an app");
          return;
        }
  
        if(NowStringUtil.isStringEmpty(flags.scope)){
          this.error("Scope is required when uninstalling an app");
          return;
        }
  
        this.log("Passed checks. Uninstalling app.");
        const app = new Application(this.instance, flags.scope as string , flags.applicationId as string);
        await app.changeApplication();
        await app.uninstall();
        
        this.log("Application uninstalled successfully.");
      
      }catch(error){
        this._logger.error("Error occurred when uninstalling application.", error as Error);
        this.error(error as Error);
      }

    }else{
      this.error("Validation failed. Please provide applicationId and scope.");
    }

  }
}

