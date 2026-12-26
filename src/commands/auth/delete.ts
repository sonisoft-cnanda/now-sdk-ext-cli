import {Args, Flags} from '@oclif/core'
import {deleteAlias, deleteAllAliases} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {usageError} from '../../common/exit-codes.js'

export class AuthDelete extends CredentialStoreCommand {
  static args = {
    alias: Args.string({description: 'Alias to remove. Required unless --all is given.', required: false}),
  }
  static description = 'Deletes the credential of one alias, or of every alias, from the bundled store on this machine.\n\n' +
    'There is no prompt and no undo: sign in again with nex auth add to get an alias back. Removing every alias ' +
    'takes --all together with --confirm; --all with an alias is refused, because it is not clear which was meant. ' +
    'An alias that is not stored fails. The instance is not contacted, so the password or OAuth token the alias ' +
    'held is not revoked there. --json says what was removed: the alias, or all of them.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> dev', description: 'Remove one alias'},
    {command: '<%= config.bin %> <%= command.id %> --all --confirm', description: 'Remove every stored credential'},
    {command: '<%= config.bin %> <%= command.id %> dev --json', description: 'Remove one alias and print what was removed as JSON'},
  ]
  static flags = {
    ...credStoreFlag,
    all: Flags.boolean({description: 'Remove every stored credential. Needs --confirm, and no alias', required: false}),
    confirm: Flags.boolean({description: 'With --all: yes, remove every stored credential', required: false}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['logout', 'sign out', 'forget instance', 'remove credentials', 'alias'],
    output: '{all, alias?}: alias is the one removed; with --all, all is true and there is no alias',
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

  async run(): Promise<{alias?: string; all: boolean}> {
    const {args, flags} = await this.parse(AuthDelete)

    // --all used to win over an alias given with it: `nex auth delete dev --all` removed every credential, with
    // nothing asked. Each of these is refused before the store is opened.
    if (flags.all && args.alias) {
      throw usageError(`Both an alias ("${args.alias}") and --all were given; it is not clear which was meant. Nothing was removed.`, [
        `Only that alias: ${this.config.bin} auth delete ${args.alias}`,
        `Every stored credential: ${this.config.bin} auth delete --all --confirm`,
      ])
    }

    if (flags.all && !flags.confirm) {
      throw usageError('--all removes every stored credential and cannot be undone. Add --confirm to do it. Nothing was removed.', [
        `${this.config.bin} auth delete --all --confirm`,
        `What is stored: ${this.config.bin} auth list`,
      ])
    }

    if (flags.confirm && !flags.all) {
      throw usageError('--confirm goes with --all. One alias is removed without it.', [`${this.config.bin} auth delete ${args.alias ?? '<alias>'}`])
    }

    if (flags.all) {
      await deleteAllAliases()
      this.log('Removed all stored credentials.')
      return {all: true}
    }

    if (!args.alias) {
      throw usageError('Name the alias to remove.', [`${this.config.bin} auth delete <alias>`, `What is stored: ${this.config.bin} auth list`])
    }

    if (!(await deleteAlias(args.alias))) {
      this.error(`No such alias "${args.alias}".`, {suggestions: ['Run "nex auth list" to see stored aliases.']})
    }

    this.log(`Removed "${args.alias}".`)
    return {alias: args.alias, all: false}
  }
}
