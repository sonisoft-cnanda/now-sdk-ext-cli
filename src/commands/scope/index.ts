 
import { Flags } from '@oclif/core'
import { ScopeManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { ScopeDisplayService } from '../../services/scope-display.service.js'

export class Scope extends AuthenticatedCommand<typeof Scope> {

  static args = {
  }
  static description = 'Returns the application that the application picker reports as current for this user: its name, scope ' +
    'and sys_id. With --list it returns up to 100 applications from sys_scope instead, in no particular ' +
    'order: the text output shows the name, scope and sys_id of each, and --json returns the complete ' +
    'records.\n\n' +
    'The sys_id is the value that nex scope set and the --target-scope of nex flow copy take. --list cannot ' +
    'be filtered: nex query app finds an application by part of its name.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %>',
      description: 'Get the current application scope',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --list',
      description: 'List all available applications',
    },
    {
      command: '<%= config.bin %> <%= command.id %> -l --json',
      description: 'List applications as JSON',
    },
  ]
  static flags = {
    'list': Flags.boolean({
      char: 'l',
      default: false,
      description: 'List applications from sys_scope (at most 100) instead of showing the current one',
      required: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'read',
    keywords: ['application', 'sys_scope', 'current app', 'application picker', 'scope sys_id'],
    output: 'current: {sys_id, name, scope}; with --list: {applications[], total}',
    seeAlso: ['scope set', 'query app', 'update-set current'],
    useFor: [
      'which application scope I am working in',
      'the sys_id of an application, to pass to another command',
    ],
    useInstead: [
      {command: 'scope set', for: 'switching the current application'},
      {command: 'query app', for: 'finding an application by part of its name (--list returns at most 100, unfiltered)'},
      {command: 'update-set current', for: 'the current update set'},
    ],
  }
static summary = 'Show the current application scope, or list applications with --list.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Scope)
    const displayService = new ScopeDisplayService()

    try {
      const scopeMgr = new ScopeManager(this.instance)

      if (flags.list) {
        this.log('Fetching available applications...')
        const apps = await scopeMgr.listApplications()

        const lines = displayService.formatAppList(apps, (flags.json ?? false) ?? false)
        for (const line of lines) {
          (flags.json ?? false) ? console.log(line) : this.log(line)
        }
      } else {
        this.log('Fetching current application scope...')
        const app = await scopeMgr.getCurrentApplication()

        const lines = displayService.formatCurrentApp(app, (flags.json ?? false) ?? false)
        for (const line of lines) {
          (flags.json ?? false) ? console.log(line) : this.log(line)
        }
      }
    } catch (error) {
      this._logger.error("Error occurred when fetching scope information.", error as Error)
      this.error(error as Error)
    }
  }
}
