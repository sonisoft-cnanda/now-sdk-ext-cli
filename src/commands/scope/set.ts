 
import { Flags } from '@oclif/core'
import { ScopeManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { ScopeDisplayService } from '../../services/scope-display.service.js'

export class Set extends AuthenticatedCommand<typeof Set> {

  static args = {
  }
  static description = 'Changes the application that the application picker reports as current for this user, then reads it ' +
    'back. The result names the application, says whether the change was verified, and lists any warnings; ' +
    'the previous application is in --json only. --app-id is the 32-character sys_id of the application, or ' +
    'global.\n\n' +
    'No update set is chosen by this command. To work in an update set of another application, nex update-set ' +
    'use switches the application and the update set together and saves both for later sessions.'
  static examples = [
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123def456ghi789jkl012mno345pq',
      description: 'Set application scope by sys_id',
    },
    {
      command: '<%= config.bin %> <%= command.id %> --app-id abc123def456ghi789jkl012mno345pq --json',
      description: 'Set application scope and output as JSON',
    },
  ]
  static flags = {
    'app-id': Flags.string({
      description: 'sys_id of the application (32 hexadecimal characters), or global',
      required: true,
    }),
  }
static guide: CommandGuide = {
    effect: 'write',
    keywords: ['change scope', 'switch application', 'application picker', 'current app'],
    output: '{success, application, scope, sysId, previousScope{sys_id, name}, verified, warnings[]}',
    seeAlso: ['scope', 'update-set use', 'query app'],
    useFor: [
      'switching the current application before making changes in it',
      'returning to the Global scope (--app-id global)',
    ],
    useInstead: [
      {command: 'scope', for: 'seeing the current application, or listing sys_ids with --list'},
      {command: 'update-set use', for: 'working in an update set of another application: it switches the application too, and saves both'},
    ],
  }
static summary = 'Switch the current application scope to the application with the given sys_id.'

  async run(): Promise<void> {
    const { flags } = await this.parse(Set)
    const displayService = new ScopeDisplayService()

    try {
      const scopeMgr = new ScopeManager(this.instance)
      const appId = flags['app-id'] as string

      this.log(`Setting application scope to ${appId}...`)
      const result = await scopeMgr.setCurrentApplication(appId)

      const lines = displayService.formatSetResult(result, (flags.json ?? false) ?? false)
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line)
      }
    } catch (error) {
      this._logger.error("Error occurred when setting application scope.", error as Error)
      this.error(error as Error)
    }
  }
}
