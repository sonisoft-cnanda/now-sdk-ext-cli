import {Flags} from '@oclif/core'

import {type CommandGuide} from '../../common/command-guide.js'
import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export default class AuthImport extends CredentialStoreCommand {
  static description = 'Reads the aliases the ServiceNow SDK holds and copies them into the bundled store; the source is left as it is.\n\n' +
    '--from now-sdk reads the encrypted store of SDK 4.14 and newer (~/.now-sdk/credentials.enc by default); ' +
    '--from keyring reads the OS keyring entry of SDK 4.13 and older. A keyring import is refused once a 4.14 or ' +
    'newer store exists, because the keyring copy is no longer updated: --allow-stale imports it anyway. Either ' +
    'source may prompt for a wallet password.\n\n' +
    'The aliases found are listed with their type and instance, never their secrets. Aliases already in the ' +
    'bundled store are skipped unless --overwrite. --dry-run lists what was found and writes nothing. There is ' +
    'no --json output, and no instance is contacted.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --from now-sdk --dry-run', description: 'Preview an import from the encrypted SDK store'},
    {command: '<%= config.bin %> <%= command.id %> --from keyring', description: 'Import aliases from a legacy keyring'},
  ]
  static flags = {
    ...credStoreFlag,
    'allow-stale': Flags.boolean({description: 'With --from keyring: import the keyring copy even though a newer SDK store exists. Default: refuse.'}),
    'dry-run': Flags.boolean({description: 'List the credentials found without writing any.'}),
    from: Flags.option({
      description: 'Source store: now-sdk for SDK 4.14 and newer, keyring for SDK 4.13 and older.',
      options: ['now-sdk', 'keyring'] as const,
      required: true,
    })(),
    overwrite: Flags.boolean({description: 'Replace aliases that already exist in the bundled store. Default: skip them.'}),
  }
  static guide: CommandGuide = {
    effect: 'local',
    keywords: ['now-sdk', 'migrate credentials', 'keyring', 'sdk auth', 'copy aliases'],
    seeAlso: ['auth list', 'auth add', 'auth doctor'],
    useFor: [
      'reusing the instances already signed in with the ServiceNow SDK',
      'moving to the bundled store without signing in again',
      'previewing which SDK aliases exist: --dry-run',
    ],
    useInstead: [
      {command: 'auth add', for: 'an instance the SDK holds no credential for'},
      {command: 'auth list', for: 'what the bundled store already holds'},
    ],
  }
  static summary = 'Copy credentials from the ServiceNow SDK store or OS keyring into the bundled store.'

  async run(): Promise<void> {
    const {flags} = await this.parse(AuthImport)
    const options = ['import', '--from', flags.from]
    if (flags['dry-run']) options.push('--dry-run')
    if (flags['allow-stale']) options.push('--allow-stale')
    if (flags.overwrite) options.push('--overwrite')
    await this.runCredentialCommand('runCredstoreCli', options)
  }
}
