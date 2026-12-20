import {Args} from '@oclif/core'
import {setDefaultAlias} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export class AuthUse extends CredentialStoreCommand {
  static args = {
    alias: Args.string({description: 'Stored alias to make the default. nex auth list shows the aliases.', required: true}),
  }
  static description = 'Sets the default alias in the bundled credential store on this machine; no instance is contacted.\n\n' +
    'Every later nex command run without --auth uses this alias, in this and in every other shell, until the ' +
    'default is changed again. The alias must already be stored: one that is not fails. To use another instance ' +
    'for one command only, pass --auth <alias> to that command instead. With SN_CRED_STORE_DISABLE set, commands ' +
    'read credentials from the ServiceNow SDK and this default is not used. There is no --json output.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> dev', description: 'Make dev the default'},
    {command: '<%= config.bin %> <%= command.id %> test', description: 'Switch the default to the alias test'},
  ]
  static flags = {...credStoreFlag}
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['default instance', 'switch instance', 'select alias', 'change instance'],
    seeAlso: ['auth list', 'auth add'],
    useFor: [
      'choosing which instance commands use when --auth is left out',
      'switching between a dev and a test instance for a series of commands',
    ],
    useInstead: [
      {command: 'auth list', for: 'seeing the aliases and the current default'},
      {command: 'auth add', for: 'an instance that is not stored yet; adding one makes it the default'},
      {command: 'update-set use', for: 'choosing the update set your changes are captured in'},
      {command: 'scope set', for: 'switching the current application on the instance'},
    ],
  }
  static summary = 'Make a stored alias the default, used when --auth is omitted.'

  async run(): Promise<void> {
    const {args} = await this.parse(AuthUse)

    if (!(await setDefaultAlias(args.alias))) {
      this.error(`No such alias "${args.alias}".`, {suggestions: ['Run "nex auth list" to see stored aliases.']})
    }

    this.log(`Default alias is now "${args.alias}"`)
  }
}
