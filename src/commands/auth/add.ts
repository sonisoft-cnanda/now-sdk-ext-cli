import {Args, Errors, Flags} from '@oclif/core'
import {type AliasInfo, listAliases} from '@sonisoft/sn-credstore'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'
import {usageError} from '../../common/exit-codes.js'
import {captureStoreCommand} from './backend.js'

export default class AuthAdd extends CredentialStoreCommand {
  static args = {instance: Args.string({description: 'Instance name (dev12345 means https://dev12345.service-now.com) or an HTTPS origin with no path', ignoreStdin: true, required: true})}
  static description = 'Checks a sign-in against the instance, then saves the credential in the bundled store on this machine.\n\n' +
    'The alias becomes the default, and an alias that already exists has its credential replaced. OAuth prints a ' +
    'URL to open in a browser and asks for the authorization code at a prompt, so it needs a terminal. Basic ' +
    'checks the user name and password by logging in; with --alias, --username and --password-stdin it needs no ' +
    'terminal, unless the instance asks for an MFA code.\n\n' +
    'Whatever is left out is asked for at a prompt: the type (oauth, or basic when --username or --password-stdin ' +
    'is given), the alias, the user name (admin) and the password. A password is never taken as an argument: ' +
    'pipe it to --password-stdin. Nothing is changed on the instance beyond signing in.\n\n' +
    '--json returns the saved alias as nex auth list shows it: its instance URL, type, and the user name or the ' +
    'token expiry, never the password or a token. The prompts and the OAuth URL are written to stderr.'
  static enableJsonFlag = true
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> dev12345 --alias dev --type oauth', description: 'Sign in interactively with OAuth'},
    {command: '<%= config.bin %> <%= command.id %> dev12345 --alias dev --type basic --username admin --password-stdin < /run/secrets/sn-password', description: 'Read a basic-auth password from a protected file'},
    {command: '<%= config.bin %> <%= command.id %> dev12345 --alias dev --type basic --username admin --password-stdin --json < /run/secrets/sn-password', description: 'The same, with the saved alias as one JSON document'},
  ]
  static flags = {
    ...credStoreFlag,
    alias: Flags.string({description: 'Alias to save the credential under; it becomes the default. Asked for at a prompt when omitted. "all" is reserved.'}),
    'password-stdin': Flags.boolean({description: 'Read the basic-auth password from standard input, which must be a pipe. Implies basic.'}),
    type: Flags.option({description: 'Authentication method. Asked for at a prompt when omitted (oauth by default), unless --username or --password-stdin is given.', options: ['oauth', 'basic'] as const})(),
    username: Flags.string({description: 'Basic-auth user name. Implies basic. Asked for at a prompt when omitted (admin by default).'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['login', 'sign in', 'credentials', 'oauth', 'basic auth', 'password', 'connect to an instance', 'alias'],
    output: '{alias, isDefault, type, instanceUrl, username?, expiresAt?, expired?}: username for basic; expiresAt (UNIX seconds) and expired for oauth',
    seeAlso: ['auth list', 'auth use', 'auth doctor'],
    useFor: [
      'signing in to an instance for the first time',
      'adding a second instance under its own alias',
      'replacing the stored credential of an alias after a password change or a revoked token',
    ],
    useInstead: [
      {command: 'auth use', for: 'making an alias that is already stored the default'},
      {command: 'auth import', for: 'instances the ServiceNow SDK is already signed in to: copy them instead of signing in again'},
      {command: 'auth list', for: 'seeing which aliases are stored'},
    ],
  }
  static summary = 'Sign in to an instance and save the credential under an alias, as the default.'

  async run(): Promise<AliasInfo | undefined> {
    const usesPasswordStdin = this.argv.some(arg => arg === '--password-stdin' || arg.startsWith('--password-stdin='))
    const {args, flags} = await this.parse(AuthAdd).catch((error: unknown) => {
      if (!usesPasswordStdin) throw error
      // Parse errors can quote an argument or flag that was meant to be a password.
      if (error instanceof Errors.CLIError && error.constructor.name === 'RequiredArgsError') {
        throw usageError('Missing required instance argument. Pass the instance name or HTTPS origin and pipe the password to --password-stdin.')
      }

      throw usageError('Invalid arguments for nex auth add. Pipe the password to --password-stdin. ' +
        'If you passed a password on the command line, treat it as compromised and rotate it. See nex auth add --help.')
    })
    const options = [`--add=${args.instance}`]
    if (flags.alias !== undefined) options.push(`--alias=${flags.alias}`)
    if (flags.type !== undefined) options.push(`--type=${flags.type}`)
    if (flags.username !== undefined) options.push(`--username=${flags.username}`)
    if (flags['password-stdin']) options.push('--password-stdin')

    if (!this.jsonEnabled()) {
      await this.runCredentialCommand('runAuthCli', options)
      return
    }

    await captureStoreCommand(() => this.runCredentialCommand('runAuthCli', options))
    // The document is read back from the store, where an alias carries no secret. An alias asked for at a
    // prompt is not known here: the sign-in made it the default, and that is how it is found.
    const {aliases} = await listAliases()
    const saved = aliases.find(info => (flags.alias === undefined ? info.isDefault : info.alias === flags.alias))
    if (!saved) {
      this.error('The sign-in finished, but the store does not list the alias it saved.', {suggestions: ['Run "nex auth list" to see stored aliases.']})
    }

    return saved
  }
}
