/* eslint-disable @typescript-eslint/no-unused-vars */
 
import {Args, Command, Flags} from '@oclif/core'
import {  Application, ApplicationManager, BackgroundScriptExecutor , Logger, NowStringUtil , ServiceNowInstance } from '@sonisoft/now-sdk-ext-core';
import fs from 'node:fs';
import path from 'node:path';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'

export class Install extends AuthenticatedCommand<typeof Install> {

  static args = {
  }
  static description = 'Sends the JSON file at --definitionPath to the CI/CD batch install API of the instance and waits for the ' +
    'batch, polling every 5 seconds for up to 30 minutes. Both --batch and --definitionPath are needed: ' +
    'without them the command does nothing and still exits 0.\n\n' +
    'The file is sent as it is. It holds a name and a packages array, and each package has id (the ' +
    'application sys_id), type, requested_version and, optionally, requested_customization_version, ' +
    'load_demo_data and notes. Check the file against the instance first with nex store validate, which ' +
    'reports which applications are already at the requested version.\n\n' +
    'On success it prints "true"; a failed or timed-out batch is an error. The output is text only: --json ' +
    'prints nothing.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --batch --definitionPath ./apps-to-install.json',
      description: 'Install applications from a batch definition file',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -b -d ./batch-apps.json',
      description: 'Install with short flags',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -b -d ./apps.json --log-level debug',
      description: 'Install with debug logging to troubleshoot issues',
    },
  ]
  static flags = {
    batch: Flags.boolean({
      char: 'b', 
      description: 'Run the batch install. Needed: without it the command does nothing.', 
      required: false
    }),
    definitionPath: Flags.string({
      char: 'd', 
      description: 'Path to the JSON batch definition file (needed with --batch)', 
      required: false
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['batch install', 'ci/cd', 'sn_cicd', 'packages', 'environment setup'],
    seeAlso: ['store validate', 'store install', 'app repo-install'],
    useFor: [
      'installing a list of applications in one run from a file',
      'bringing an instance up to a set of application versions',
    ],
    useInstead: [
      {command: 'store validate', for: 'checking the batch file against the instance without installing anything'},
      {command: 'store install', for: 'one application from the ServiceNow Store, by sys_id and version'},
      {command: 'app repo-install', for: 'one application from the company repository, by scope'},
      {command: 'store update', for: 'updating one installed Store application'},
    ],
  }
static summary = 'Install or upgrade several applications listed in a batch definition file.'


  async run(): Promise<void> {
    const {args, flags} = await this.parse(Install);
    
    this.log("App Install Command Executed.");
    
    if(!NowStringUtil.isStringEmpty(flags.batch) && !NowStringUtil.isStringEmpty(flags.definitionPath)){
      try{
        this.log("Installing app");

        if(NowStringUtil.isStringEmpty(flags.definitionPath)){
          this.error("Batch definition patch is required to execute install.");
          return;
        }
  
        const appManager = new ApplicationManager(this.instance);
        const result = await appManager.installBatch(path.resolve(flags.definitionPath as string));
        this.log(result.toString());
     
      }catch(error){
        this._logger.error("Error occurred.", error as Error);
        this.error(error as Error);
      }
       
    
    }

  }
}
