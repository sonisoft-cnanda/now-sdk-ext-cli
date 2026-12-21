/* eslint-disable perfectionist/sort-objects */
import {Flags} from '@oclif/core'
import { Application, NowStringUtil } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js';
import { type UninstallDocument } from './uninstall.js';

export class App extends AuthenticatedCommand<typeof App> {

  static args = {
  }
  static description = 'With --uninstall, --applicationId and --scope it removes the application from the instance, exactly as ' +
    'nex app uninstall does. Without --uninstall it fails with "No action specified". Prefer nex app ' +
    'uninstall, whose flags are declared as required.\n\n' +
    'A Store application is uninstalled; any other scoped application is deleted with the delete-all option ' +
    'of the platform, which removes what it contains. The application is first made the current application ' +
    'of the session, and the command waits for the uninstall to finish and checks that the application is ' +
    'gone. The text output is progress lines; --json prints one document after the application is gone, and ' +
    'a failed uninstall is an error.'
  static enableJsonFlag = true
  static examples = [
    {
      description: 'Uninstall an application by sys_id and scope',
      command: '<%= config.bin %> <%= command.id %> --uninstall --applicationId a1b2c3d4e5f6 --scope x_my_custom_app',
    },
    {
      description: 'Uninstall with enhanced debug logging',
      command: '<%= config.bin %> <%= command.id %> -u -i a1b2c3d4e5f6 -s x_my_custom_app --log-level debug',
    },
    {
      description: 'Uninstall using short flags',
      command: '<%= config.bin %> <%= command.id %> -u -i a1b2c3d4e5f6 -s x_my_custom_app',
    },
  ]
  static flags = {
    // from: Flags.string({char: 'f', description: 'Who is saying hello', required: true}),
    uninstall: Flags.boolean({char: 'u', description: 'Uninstall the application. Without it the command fails with "No action specified".', required: false}),
    
    applicationId: Flags.string({char: 'i', description: 'sys_id of the application (needed with --uninstall)', required: false}),
    scope: Flags.string({char: 's', description: 'Scope of the application, e.g. x_my_custom_app (needed with --uninstall)', required: false}),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['remove application', 'delete application', 'uninstall'],
    output: '{uninstalled, applicationId, scope}',
    seeAlso: ['app uninstall', 'query app'],
    useFor: [
      'uninstalling a Store application from an instance',
      'deleting a custom scoped application and what it contains',
    ],
    useInstead: [
      {command: 'app uninstall', for: 'the same uninstall with required flags (preferred)'},
      {command: 'query app', for: 'finding the sys_id and scope of the application first'},
      {command: 'store repair', for: 'a broken installed application: repair reinstalls it without removing it'},
    ],
  }
static summary = 'Uninstall an application when run with --uninstall. Prefer nex app uninstall.'

  // private _logger:Logger = new Logger("AppCommand");

  async run(): Promise<UninstallDocument> {
    const {flags} = await this.parse(App);

    this.log("App command");

   

    if(flags.uninstall){
    if(!isNilOrEmpty(flags.applicationId) && !isNilOrEmpty(flags.scope)){
      try{
       
          this.log("Uninstalling app");
    
          if(NowStringUtil.isStringEmpty(flags.applicationId)){
            this.error("Application ID is required when uninstalling an app");
          }
    
          if(NowStringUtil.isStringEmpty(flags.scope)){
            this.error("Scope is required when uninstalling an app");
          }
    
          this.log("Passed checks. Uninstalling app.");
          const app = new Application(this.instance, flags.scope as string , flags.applicationId as string);
          await app.changeApplication();
          await app.uninstall();

          // Core resolves only after it has checked that the application is gone, and throws otherwise.
          return {applicationId: flags.applicationId as string, scope: flags.scope as string, uninstalled: true};
       
      }catch(error){
        this._logger.error("Error occurred when executing background script.", error as Error);
        this.error(error as Error);
      }

    }else{
      this.error("Validation failed. Please provide applicationId and scope.");
    }
       
    
    }else{
      this.error("No action specified");
    }

  }
}
