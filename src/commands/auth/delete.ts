import {Args, Flags} from '@oclif/core'
import {deleteAlias, deleteAllAliases} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export class AuthDelete extends CredentialStoreCommand {
  static args = {
    alias: Args.string({description: 'Alias to remove. Required unless --all is given.', required: false}),
  }
  static description = 'Deletes the credential of one alias, or of every alias, from the bundled store on this machine.\n\n' +
    'There is no confirmation prompt and no undo: sign in again with nex auth add to get an alias back. --all ' +
    'removes every stored alias; an alias given with it is ignored. An alias that is not stored fails. The ' +
    'instance is not contacted, so the password or OAuth token the alias held is not revoked there. There is no ' +
    '--json output.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> dev', description: 'Remove one alias'},
    {command: '<%= config.bin %> <%= command.id %> --all', description: 'Remove every stored credential'},
  ]
  static flags = {
    ...credStoreFlag,
    all: Flags.boolean({description: 'Remove every stored credential. Not asked to confirm.', required: false}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['logout', 'sign out', 'forget instance', 'remove credentials', 'alias'],
    seeAlso: ['auth list', 'auth add'],
    useFor: [
      'removing an instance you no longer use',
      'clearing every stored credential from this machine',
    ],
    useInstead: [
      {command: 'auth add', for: 'replacing a credential: adding the same alias again overwrites it'},
      {command: 'auth use', for: 'changing which alias is the default without removing any'},
      {command: 'auth list', for: 'seeing the aliases before removing one'},
    ],
  }
  static summary = 'Remove one stored credential alias, or every alias with --all.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(AuthDelete)

    if (flags.all) {
      await deleteAllAliases()
      this.log('Removed all stored credentials.')
      return
    }

    if (!args.alias) {
      this.error('An alias is required, or --all to remove every credential.')
    }

    if (!(await deleteAlias(args.alias))) {
      this.error(`No such alias "${args.alias}".`, {suggestions: ['Run "nex auth list" to see stored aliases.']})
    }

    this.log(`Removed "${args.alias}".`)
  }
}
