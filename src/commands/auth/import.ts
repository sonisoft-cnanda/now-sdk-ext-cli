import {Flags} from '@oclif/core'

import {credStoreFlag} from '../../common/cred-store-flag.js'
import {CredentialStoreCommand} from '../../common/credential-store-cli.js'

export default class AuthImport extends CredentialStoreCommand {
  static description = 'Copy credentials from the ServiceNow SDK into the bundled store.'
  static examples = [
    {command: '<%= config.bin %> <%= command.id %> --from now-sdk --dry-run', description: 'Preview an import from the encrypted SDK store'},
    {command: '<%= config.bin %> <%= command.id %> --from keyring', description: 'Import aliases from a legacy keyring'},
  ]
  static flags = {
    ...credStoreFlag,
    'allow-stale': Flags.boolean({description: 'Allow a legacy keyring import when a newer SDK store exists'}),
    'dry-run': Flags.boolean({description: 'Preview the import without writing credentials'}),
    from: Flags.option({
      description: 'Source store. Use now-sdk for SDK 4.14+ or keyring for older versions.',
      options: ['now-sdk', 'keyring'] as const,
      required: true,
    })(),
    overwrite: Flags.boolean({description: 'Replace existing aliases with the imported credentials'}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(AuthImport)
    const options = ['import', '--from', flags.from]
    if (flags['dry-run']) options.push('--dry-run')
    if (flags['allow-stale']) options.push('--allow-stale')
    if (flags.overwrite) options.push('--overwrite')
    await this.runCredentialCommand('runCredstoreCli', options)
  }
}
