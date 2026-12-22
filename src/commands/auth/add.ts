import {Args, Errors, Flags} from '@oclif/core'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export default class AuthAdd extends CredentialStoreCommand {
  static args = {instance: Args.string({description: 'Instance name or HTTPS origin', ignoreStdin: true, required: true})}
  static description = 'Sign in to an instance, save the credential in the bundled store, and make its alias the default.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> dev12345 --alias dev --type oauth', description: 'Sign in interactively with OAuth'},
    {command: '<%= config.bin %> <%= command.id %> dev12345 --alias dev --type basic --username admin --password-stdin < /run/secrets/sn-password', description: 'Read a basic-auth password from a protected file'},
  ]
  static flags = {
    ...credStoreFlag,
    alias: Flags.string({description: 'Alias to save'}),
    'password-stdin': Flags.boolean({description: 'Read a basic-auth password from standard input'}),
    type: Flags.option({description: 'Authentication method', options: ['oauth', 'basic'] as const})(),
    username: Flags.string({description: 'Basic-auth username'}),
  }

  async run(): Promise<void> {
    const usesPasswordStdin = this.argv.some(arg => arg === '--password-stdin' || arg.startsWith('--password-stdin='))
    const {args, flags} = await this.parse(AuthAdd).catch((error: unknown) => {
      if (!usesPasswordStdin) throw error
      // Parse errors can quote an argument or flag that was meant to be a password.
      if (error instanceof Errors.CLIError && error.constructor.name === 'RequiredArgsError') {
        this.error('Missing required instance argument. Pass the instance name or HTTPS origin and pipe the password to --password-stdin.')
      }

      this.error('Invalid arguments for nex auth add. Pipe the password to --password-stdin. ' +
        'If you passed a password on the command line, treat it as compromised and rotate it. See nex auth add --help.')
    })
    const options = [`--add=${args.instance}`]
    if (flags.alias !== undefined) options.push(`--alias=${flags.alias}`)
    if (flags.type !== undefined) options.push(`--type=${flags.type}`)
    if (flags.username !== undefined) options.push(`--username=${flags.username}`)
    if (flags['password-stdin']) options.push('--password-stdin')

    await this.runCredentialCommand('runAuthCli', options)
  }
}
